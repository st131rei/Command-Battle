$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot '../assets/icons'
$source = [Drawing.Bitmap]::new((Join-Path $dir 'icon-src.png'))
try {
    if ($source.Width -ne 1024 -or $source.Height -ne 1024) {
        throw 'Expected a 1024x1024 icon-src.png'
    }
    foreach ($size in 512, 192, 180) {
        $name = if ($size -eq 180) { 'apple-touch-icon.png' } else { "icon-$size.png" }
        $bitmap = [Drawing.Bitmap]::new($size, $size, [Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        $attrs = [Drawing.Imaging.ImageAttributes]::new()
        try {
            $attrs.SetWrapMode([Drawing.Drawing2D.WrapMode]::TileFlipXY)
            $graphics.InterpolationMode = 'HighQualityBicubic'
            $graphics.PixelOffsetMode = 'HighQuality'
            $rect = [Drawing.Rectangle]::new(0, 0, $size, $size)
            $graphics.DrawImage($source, $rect, 0, 0, 1024, 1024, [Drawing.GraphicsUnit]::Pixel, $attrs)
            $bitmap.Save((Join-Path $dir $name), [Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $attrs.Dispose()
            $graphics.Dispose()
            $bitmap.Dispose()
        }
    }
} finally {
    $source.Dispose()
}
