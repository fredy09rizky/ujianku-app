# Membuka cadangan terenkripsi UjianKu (.ujkenc).
# Jalankan dari root repo (password arsip akan ditanyakan):
#   powershell -ExecutionPolicy Bypass -File .\worker\scripts\restore-encrypted.ps1 -File "C:\path\ujianku-cadangan-....ujkenc" -OutDir "C:\path\hasil"
# File hasil berisi kunci server + keystore asli. Lihat PANDUAN-DEPLOY.md §5.4a.

param(
  [Parameter(Mandatory = $true)][string]$File,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [System.Security.SecureString]$Password
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Convert-SecureToPlain([System.Security.SecureString]$Value) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

$plainPassword = if ($Password) {
  Convert-SecureToPlain $Password
} else {
  Convert-SecureToPlain (Read-Host -Prompt "Password arsip" -AsSecureString)
}

[byte[]]$raw = [System.IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $File).Path)
if ($raw.Length -lt 7 + 16 + 16 + 32 + 16) {
  throw "File cadangan tidak valid atau rusak."
}
[byte[]]$magic = $raw[0..6]
if ([System.Text.Encoding]::ASCII.GetString($magic) -ne "UJKUBK1") {
  throw "File bukan cadangan UjianKu."
}
[byte[]]$salt = $raw[7..22]
[byte[]]$iv = $raw[23..38]
[byte[]]$macBytes = $raw[39..70]
[byte[]]$cipher = $raw[71..($raw.Length - 1)]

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

$macInput = [System.IO.MemoryStream]::new()
try {
  $macInput.Write($salt, 0, $salt.Length)
  $macInput.Write($iv, 0, $iv.Length)
  $macInput.Write($cipher, 0, $cipher.Length)
  $mac = [System.Security.Cryptography.HMACSHA256]::new($hmacKey)
  try {
    [byte[]]$expected = $mac.ComputeHash($macInput.ToArray())
  } finally {
    $mac.Dispose()
  }
} finally {
  $macInput.Dispose()
  [Array]::Clear($hmacKey, 0, $hmacKey.Length)
}

$diff = 0
for ($i = 0; $i -lt $expected.Length; $i++) {
  $diff = $diff -bor ($expected[$i] -bxor $macBytes[$i])
}
if ($diff -ne 0) {
  throw "Password salah atau file cadangan rusak."
}

$aes = [System.Security.Cryptography.Aes]::Create()
try {
  $aes.KeySize = 256
  $aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
  $aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
  $aes.Key = $aesKey
  $aes.IV = $iv
  $decryptor = $aes.CreateDecryptor()
  try {
    [byte[]]$plainBytes = $decryptor.TransformFinalBlock($cipher, 0, $cipher.Length)
  } finally {
    $decryptor.Dispose()
  }
} finally {
  $aes.Dispose()
  [Array]::Clear($aesKey, 0, $aesKey.Length)
}

if (-not (Test-Path -LiteralPath $OutDir)) {
  New-Item -ItemType Directory -Path $OutDir | Out-Null
}
$zipStream = [System.IO.MemoryStream]::new($plainBytes, $false)
$zip = [System.IO.Compression.ZipArchive]::new($zipStream, [System.IO.Compression.ZipArchiveMode]::Read)
$hasCredentials = $false
try {
  foreach ($entry in $zip.Entries) {
    # Archives created after the keystore moved to EAS (5 Dec 2026) only contain
    # the server secrets; the loop already handles both shapes.
    if ($entry.FullName -like "apps/mobile/credentials*") {
      $hasCredentials = $true
    }
    $target = Join-Path $OutDir ($entry.FullName -replace "/", "\")
    $parent = Split-Path -Parent $target
    if ($parent -and -not (Test-Path -LiteralPath $parent)) {
      New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    $out = [System.IO.File]::Create($target)
    $source = $entry.Open()
    try {
      $source.CopyTo($out)
    } finally {
      $source.Dispose()
      $out.Dispose()
    }
    Write-Host "dipulihkan: $target"
  }
} finally {
  $zip.Dispose()
  $zipStream.Dispose()
  [Array]::Clear($plainBytes, 0, $plainBytes.Length)
}

Write-Host ""
Write-Host "Selesai. File dipulihkan ke: $OutDir"
Write-Host "Pindahkan kembali worker\.prod.secrets.json (dan file keystore bila ada) sesuai kebutuhan."
if (-not $hasCredentials) {
  Write-Warning ("Arsip ini tidak berisi file keystore/credentials APK. Kunci APK saat ini dikelola " +
    "EAS remote (credentialsSource: remote); build cukup login ke akun EAS yang benar, " +
    "jangan memilih 'Generate a new Android Keystore'.")
}
