# 生成した立ち絵(1024x1536 の PNG、背景は無地)を、ゲーム用の 512x768 JPEG(背景は黒)にする。2026-12-17
# 使い方: powershell -File scripts/art-to-jpg.ps1 <入力.png> <出力.jpg> [許容差=40] [-All] [-NoFill]
# -NoFill: 背景が透明な PNG(友人のキャラ絵の元画像)。塗りつぶさず、黒の上に重ねるだけ
# 背景: 四隅の色に近い画素を、外側からつながっている所だけ黒にする(人物の中の同じ色は残す)。-All は囲まれた所も含めて全部(人物に背景と同じ色が無いときだけ)
param([string]$In, [string]$Out, [int]$Tol = 40, [switch]$All, [switch]$NoFill)
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class BgFill {
  public static void Run(Bitmap b, int tol, bool all) {
    var r = new Rectangle(0, 0, b.Width, b.Height);
    var d = b.LockBits(r, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
    int w = b.Width, h = b.Height; var px = new int[w * h];
    Marshal.Copy(d.Scan0, px, 0, px.Length);
    int bg = px[0]; int br = (bg >> 16) & 255, bgg = (bg >> 8) & 255, bb = bg & 255;
    var seen = new bool[w * h]; var q = new Queue<int>();
    if (all) { for (int i = 0; i < w * h; i++) q.Enqueue(i); }
    for (int x = 0; x < w; x++) { q.Enqueue(x); q.Enqueue((h - 1) * w + x); }
    for (int y = 0; y < h; y++) { q.Enqueue(y * w); q.Enqueue(y * w + w - 1); }
    while (q.Count > 0) {
      int i = q.Dequeue(); if (seen[i]) continue; seen[i] = true;
      int p = px[i]; int dr = ((p >> 16) & 255) - br, dg = ((p >> 8) & 255) - bgg, db = (p & 255) - bb;
      if (Math.Abs(dr) > tol || Math.Abs(dg) > tol || Math.Abs(db) > tol) continue;
      px[i] = unchecked((int)0xFF000000);
      if (all) continue;
      int x = i % w, y = i / w;
      if (x > 0) q.Enqueue(i - 1); if (x < w - 1) q.Enqueue(i + 1); if (y > 0) q.Enqueue(i - w); if (y < h - 1) q.Enqueue(i + w);
    }
    Marshal.Copy(px, 0, d.Scan0, px.Length); b.UnlockBits(d);
  }
}
"@
$src = [System.Drawing.Bitmap]::FromFile((Resolve-Path $In))
$full = New-Object System.Drawing.Bitmap($src.Width, $src.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($full); $g.DrawImage($src, 0, 0, $src.Width, $src.Height); $g.Dispose(); $src.Dispose()
if (-not $NoFill) { [BgFill]::Run($full, $Tol, [bool]$All) }
# 黒の上に重ねる(半透明の所をそのまま JPEG にすると、透明度が捨てられて明るい斑点になる。2026-12-17)
$small = New-Object System.Drawing.Bitmap(512, 768, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($small)
$g.Clear([System.Drawing.Color]::Black)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($full, 0, 0, 512, 768); $g.Dispose(); $full.Dispose()
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ps = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ps.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]82)
$small.Save($Out, $enc, $ps); $small.Dispose()
"saved $Out"
