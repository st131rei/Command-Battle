# 星片(ガチャの通貨)の絵を、ユーザーの素材から縮めて assets/ui/ に作る(2026-12-15)
#   透過素材 → 結晶だけを正方形に切り出して 64px・128px の PNG(数字の横のアイコン)
#   背景つき → 横 768px の JPEG(大きく見せる所)
# 実行: powershell -ExecutionPolicy Bypass -File scripts/make-star-shard.ps1
param([string]$Src = "C:\Users\なかたりく\Pictures\Screenshots\new img\素材")
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot '..\assets\ui'
New-Item -ItemType Directory -Force $out | Out-Null

function Save-Resized($img, [System.Drawing.Rectangle]$from, [int]$w, [int]$h, [string]$path, [string]$fmt) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $w, $h), $from, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  if ($fmt -eq 'jpg') {
    $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $ps = New-Object System.Drawing.Imaging.EncoderParameters 1
    $ps.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]85)
    $bmp.Save($path, $enc, $ps)
  } else { $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png) }
  $bmp.Dispose()
}

# --- 透過素材: 不透明な所(アルファ > 24)を囲む四角を探す ---
$t = [System.Drawing.Bitmap]::FromFile((Join-Path $Src '星片（透過素材）.png'))
$rect = New-Object System.Drawing.Rectangle 0, 0, $t.Width, $t.Height
$data = $t.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$bytes = New-Object byte[] ($data.Stride * $t.Height)
[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
$t.UnlockBits($data)
$minX = $t.Width; $minY = $t.Height; $maxX = -1; $maxY = -1
for ($y = 0; $y -lt $t.Height; $y += 2) {
  $row = $y * $data.Stride
  for ($x = 0; $x -lt $t.Width; $x += 2) {
    if ($bytes[$row + $x * 4 + 3] -gt 24) {
      if ($x -lt $minX) { $minX = $x }; if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }; if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
if ($maxX -lt 0) { throw '不透明な所が見つかりません' }
$side = [int]([Math]::Max($maxX - $minX, $maxY - $minY) * 1.08)
$cx = [int](($minX + $maxX) / 2); $cy = [int](($minY + $maxY) / 2)
$sq = New-Object System.Drawing.Rectangle ($cx - [int]($side / 2)), ($cy - [int]($side / 2)), $side, $side
Write-Output "crystal box: $minX,$minY - $maxX,$maxY  square: $sq"
foreach ($n in 64, 128) { Save-Resized $t $sq $n $n (Join-Path $out "star-shard-$n.png") 'png' }
$t.Dispose()

# --- 背景つき ---
$c = [System.Drawing.Bitmap]::FromFile((Join-Path $Src '星片.png'))
$h = [int]($c.Height * 768 / $c.Width)
Save-Resized $c (New-Object System.Drawing.Rectangle 0, 0, $c.Width, $c.Height) 768 $h (Join-Path $out 'star-shard-card.jpg') 'jpg'
$c.Dispose()
Get-ChildItem $out | Select-Object Name, Length
