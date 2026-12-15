# 覚醒石(キャラごと)の絵を、ユーザーの素材から切り抜いて assets/ui/awaken/<キャラid>.png に作る(2026-12-15)
#   SR: 透過素材3枚(1枚に3人、左から順)→ 不透明な所を囲む正方形に切り出して 128px
#   SSR: 透過素材1枚(3×3)→ マスごとに同じく切り出して 128px
# 実行: powershell -ExecutionPolicy Bypass -File scripts/make-awaken-stones.ps1
param([string]$Src = "C:\Users\なかたりく\Pictures\Screenshots\new img\素材", [int]$Size = 128)
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot '..\assets\ui\awaken'
New-Item -ItemType Directory -Force $out | Out-Null

function Read-Pixels($bmp) {
  $rect = New-Object System.Drawing.Rectangle 0, 0, $bmp.Width, $bmp.Height
  $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $bytes = New-Object byte[] ($data.Stride * $bmp.Height)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
  $bmp.UnlockBits($data)
  return @{ b = $bytes; stride = $data.Stride }
}
function Save-Square($img, [System.Drawing.Rectangle]$from, [string]$path) {
  $bmp = New-Object System.Drawing.Bitmap $Size, $Size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $Size, $Size), $from, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
# 不透明な所(アルファ > $th)を囲む正方形(余白 4%)
function Get-Box($px, [int]$x0, [int]$y0, [int]$x1, [int]$y1, [int]$th) {
  $minX = $x1; $minY = $y1; $maxX = -1; $maxY = -1
  for ($y = $y0; $y -lt $y1; $y += 2) {
    $row = $y * $px.stride
    for ($x = $x0; $x -lt $x1; $x += 2) {
      if ($px.b[$row + $x * 4 + 3] -gt $th) {
        if ($x -lt $minX) { $minX = $x }; if ($x -gt $maxX) { $maxX = $x }
        if ($y -lt $minY) { $minY = $y }; if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  $side = [int]([Math]::Max($maxX - $minX, $maxY - $minY) * 1.04)
  $cx = [int](($minX + $maxX) / 2); $cy = [int](($minY + $maxY) / 2)
  return New-Object System.Drawing.Rectangle ($cx - [int]($side / 2)), ($cy - [int]($side / 2)), $side, $side
}

# ---- SR ----
$sr = @(
  @{ file = 'SR覚醒石（まつむら、おがた、かずま）.png'; ids = @('matsumura', 'ogata', 'kazuma') },
  @{ file = 'SR覚醒石（きんぱら、やまぐち、うすくら）.png'; ids = @('kinpara', 'yamaguchi', 'usukura') },
  @{ file = 'SR覚醒石（すがい、なおと、なかた）.png'; ids = @('sugai', 'naoto', 'nakata') }
)
foreach ($s in $sr) {
  $img = [System.Drawing.Bitmap]::FromFile((Join-Path $Src $s.file))
  $px = Read-Pixels $img
  $w = [int]($img.Width / 3)
  for ($i = 0; $i -lt 3; $i++) {
    $box = Get-Box $px ($i * $w) 0 (($i + 1) * $w) $img.Height 40
    Save-Square $img $box (Join-Path $out "$($s.ids[$i])-sr.png")
    Write-Output "$($s.ids[$i])-sr $box"
  }
  $img.Dispose()
}

# ---- SSR(3×3、左上から横に。これも背景は透明)----
$ssrIds = @('yamaguchi', 'usukura', 'ogata', 'kazuma', 'kinpara', 'sugai', 'naoto', 'nakata', 'matsumura')
$img = [System.Drawing.Bitmap]::FromFile((Join-Path $Src 'SSR覚醒石.png'))
$px = Read-Pixels $img
$cw = [int]($img.Width / 3); $ch = [int]($img.Height / 3)
for ($k = 0; $k -lt 9; $k++) {
  $x0 = ($k % 3) * $cw; $y0 = [int][Math]::Floor($k / 3) * $ch
  $box = Get-Box $px $x0 $y0 ($x0 + $cw) ($y0 + $ch) 40
  Save-Square $img $box (Join-Path $out "$($ssrIds[$k])-ssr.png")
  Write-Output "$($ssrIds[$k])-ssr $box"
}
$img.Dispose()
Get-ChildItem $out | Measure-Object -Property Length -Sum | Select-Object Count, Sum
