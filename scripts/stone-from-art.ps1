# 生成した覚醒石の絵(黒地)を、透過 PNG の覚醒石アイコン(assets/ui/awaken/<キャラid>.png)にする。2026-12-17
# 使い方: powershell -File scripts/stone-from-art.ps1 <入力.png> <出力.png> [大きさ=128]
# 外側からつながった暗い所(R・G・B のいちばん大きい値が $Dark 未満)を透明にする。暗いほど透明(縁がぎざぎざにならないように)
param([string]$In, [string]$Out, [int]$Size = 128, [int]$Dark = 60)
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class StoneCut {
  // 戻り値: 不透明な所を囲む正方形 { x, y, side }
  public static int[] Run(Bitmap b, int dark) {
    var r = new Rectangle(0, 0, b.Width, b.Height);
    var d = b.LockBits(r, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
    int w = b.Width, h = b.Height; var px = new int[w * h];
    Marshal.Copy(d.Scan0, px, 0, px.Length);
    var seen = new bool[w * h]; var q = new Queue<int>();
    for (int x = 0; x < w; x++) { q.Enqueue(x); q.Enqueue((h - 1) * w + x); }
    for (int y = 0; y < h; y++) { q.Enqueue(y * w); q.Enqueue(y * w + w - 1); }
    while (q.Count > 0) {
      int i = q.Dequeue(); if (seen[i]) continue; seen[i] = true;
      int p = px[i]; int m = Math.Max((p >> 16) & 255, Math.Max((p >> 8) & 255, p & 255));
      if (m >= dark) continue;
      int a = Math.Max(0, Math.Min(255, (m - 12) * 255 / Math.Max(1, dark - 12)));
      px[i] = (a << 24) | (p & 0xFFFFFF);
      int x = i % w, y = i / w;
      if (x > 0) q.Enqueue(i - 1); if (x < w - 1) q.Enqueue(i + 1); if (y > 0) q.Enqueue(i - w); if (y < h - 1) q.Enqueue(i + w);
    }
    int minX = w, minY = h, maxX = -1, maxY = -1;
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) if (((px[y * w + x] >> 24) & 255) > 40) {
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    Marshal.Copy(px, 0, d.Scan0, px.Length); b.UnlockBits(d);
    int side = (int)(Math.Max(maxX - minX, maxY - minY) * 1.04);
    return new int[] { (minX + maxX) / 2 - side / 2, (minY + maxY) / 2 - side / 2, side };
  }
}
"@
$src = [System.Drawing.Bitmap]::FromFile((Resolve-Path $In))
$full = New-Object System.Drawing.Bitmap($src.Width, $src.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($full); $g.DrawImage($src, 0, 0, $src.Width, $src.Height); $g.Dispose(); $src.Dispose()
$box = [StoneCut]::Run($full, $Dark)
$bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear([System.Drawing.Color]::Transparent)
$g.DrawImage($full, (New-Object System.Drawing.Rectangle 0, 0, $Size, $Size), (New-Object System.Drawing.Rectangle $box[0], $box[1], $box[2], $box[2]), [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose(); $full.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
"saved $Out"
