# Cadangan terenkripsi UjianKu (keystore APK + kunci server produksi).
# Jalankan dari root repo:
#   powershell -ExecutionPolicy Bypass -File .\worker\scripts\backup-encrypted.ps1
# Anda akan diminta mengetik password arsip dua kali. Password TIDAK disimpan di file mana pun.
# Simpan file .ujkenc di tempat aman (flashdisk/cloud pribadi) dan ingat password-nya.
# Pulihkan dengan .\worker\scripts\restore-encrypted.ps1 (lihat PANDUAN-DEPLOY.md §5.4a).

param(
  [string]$Repo = "",
  [string]$OutDir = "$env:USERPROFILE\Documents\ujianku-backup",
  [System.Security.SecureString]$Password
)

$ErrorActionPreference = "Stop"
if (-not $Repo) {
  # worker/scripts -> worker -> repo root
  $Repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$sources = New-Object System.Collections.Generic.List[string]
# The server secrets are the only mandatory backup: without them the deployed
# worker's sessions, encrypted form links, and token reprints cannot be restored.
$sources.Add("worker\.prod.secrets.json")
# Keystore/credentials moved to EAS (remote) on 5 Dec 2026 and the local files
# were deleted. If a copy still exists on this machine it is included; otherwise
# the backup simply covers the server secrets and prints a warning.
$credentialsJson = "apps\mobile\credentials.json"
if (Test-Path -LiteralPath (Join-Path $Repo $credentialsJson)) {
  $sources.Add($credentialsJson)
}
$credentialsDir = Join-Path $Repo "apps\mobile\credentials"
if (Test-Path -LiteralPath $credentialsDir) {
  Get-ChildItem -LiteralPath $credentialsDir -File | ForEach-Object {
    $sources.Add("apps\mobile\credentials\" + $_.Name)
  }
}
if ($sources.Count -eq 1) {
  Write-Warning ("File keystore/credentials APK tidak ada di mesin ini. " +
    "Kunci APK dikelola EAS remote (credentialsSource: remote) - cadangan ini hanya berisi kunci server. " +
    "Pastikan akses akun EAS tetap aman.")
}

foreach ($relative in $sources) {
  if (-not (Test-Path -LiteralPath (Join-Path $Repo $relative))) {
    throw "File tidak ditemukan: $relative"
  }
}

function Convert-SecureToPlain([System.Security.SecureString]$Value) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

function Read-ArchivePassword {
  $first = Read-Host -Prompt "Password arsip (minimal 8 karakter)" -AsSecureString
  $second = Read-Host -Prompt "Ulangi password arsip" -AsSecureString
  $plainA = Convert-SecureToPlain $first
  $plainB = Convert-SecureToPlain $second
  if ($plainA -ne $plainB) {
    throw "Password tidak sama. Ulangi skrip."
  }
  if ($plainA.Length -lt 8) {
    throw "Password minimal 8 karakter."
  }
  return $plainA
}

$plainPassword = if ($Password) { Convert-SecureToPlain $Password } else { Read-ArchivePassword }

try {
  $zipStream = [System.IO.MemoryStream]::new()
  $zip = [System.IO.Compression.ZipArchive]::new(
    $zipStream, [System.IO.Compression.ZipArchiveMode]::Create, $true)
  try {
    foreach ($relative in $sources) {
      $full = Join-Path $Repo $relative
      $entry = $zip.CreateEntry(($relative -replace "\\", "/"))
      $entryStream = $entry.Open()
      try {
        $bytes = [System.IO.File]::ReadAllBytes($full)
        $entryStream.Write($bytes, 0, $bytes.Length)
      } finally {
        $entryStream.Dispose()
      }
    }
  } finally {
    $zip.Dispose()
  }
  [byte[]]$plainBytes = $zipStream.ToArray()
  $zipStream.Dispose()

  [byte[]]$salt = [byte[]]::new(16)
  [byte[]]$iv = [byte[]]::new(16)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($salt)
    $rng.GetBytes($iv)
  } finally {
    $rng.Dispose()
  }

  [byte[]]$passwordBytes = [System.Text.Encoding]::UTF8.GetBytes($plainPassword)
  $derive = [System.Security.Cryptography.Rfc2898DeriveBytes]::new(
    $passwordBytes, $salt, 200000, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
  try {
    [byte[]]$material = $derive.GetBytes(64)
  } finally {
    $derive.Dispose()
    [Array]::Clear($passwordBytes, 0, $passwordBytes.Length)
  }
  [byte[]]$aesKey = $material[0..31]
  [byte[]]$hmacKey = $material[32..63]
  [Array]::Clear($material, 0, $material.Length)

  $aes = [System.Security.Cryptography.Aes]::Create()
  try {
    $aes.KeySize = 256
    $aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
    $aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
    $aes.Key = $aesKey
    $aes.IV = $iv
    $encryptor = $aes.CreateEncryptor()
    try {
      [byte[]]$cipher = $encryptor.TransformFinalBlock($plainBytes, 0, $plainBytes.Length)
    } finally {
      $encryptor.Dispose()
    }
  } finally {
    $aes.Dispose()
    [Array]::Clear($aesKey, 0, $aesKey.Length)
  }

  $macInput = [System.IO.MemoryStream]::new()
  try {
    $macInput.Write($salt, 0, $salt.Length)
    $macInput.Write($iv, 0, $iv.Length)
    $macInput.Write($cipher, 0, $cipher.Length)
    $mac = [System.Security.Cryptography.HMACSHA256]::new($hmacKey)
    try {
      [byte[]]$macBytes = $mac.ComputeHash($macInput.ToArray())
    } finally {
      $mac.Dispose()
    }
  } finally {
    $macInput.Dispose()
    [Array]::Clear($hmacKey, 0, $hmacKey.Length)
  }

  [byte[]]$magic = [System.Text.Encoding]::ASCII.GetBytes("UJKUBK1")
  if (-not (Test-Path -LiteralPath $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir | Out-Null
  }
  $stamp = Get-Date -Format "yyyyMMdd-HHmm"
  $outPath = Join-Path $OutDir ("ujianku-cadangan-$stamp.ujkenc")
  $fileStream = [System.IO.File]::Create($outPath)
  try {
    $fileStream.Write($magic, 0, $magic.Length)
    $fileStream.Write($salt, 0, $salt.Length)
    $fileStream.Write($iv, 0, $iv.Length)
    $fileStream.Write($macBytes, 0, $macBytes.Length)
    $fileStream.Write($cipher, 0, $cipher.Length)
  } finally {
    $fileStream.Dispose()
  }
  [Array]::Clear($plainBytes, 0, $plainBytes.Length)

  $hash = (Get-FileHash -LiteralPath $outPath -Algorithm SHA256).Hash
  Write-Host ""
  Write-Host "Cadangan terenkripsi dibuat: $outPath"
  Write-Host "Ukuran : $((Get-Item -LiteralPath $outPath).Length) byte"
  Write-Host "SHA256 : $hash"
  $isinya = if ($sources.Count -eq 1) { "kunci server (keystore APK dikelola EAS remote)." } else { "kunci server + file keystore APK." }
  Write-Host "Isi    : $isinya"
  Write-Host "Simpan file ini di tempat aman. Password arsip TIDAK tersimpan di mana pun."
} finally {
  $plainPassword = $null
}
