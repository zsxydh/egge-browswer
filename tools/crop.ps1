param([string]$Src, [string]$Out, [int]$X = 0, [int]$Y = 0, [int]$W = 1440, [int]$H = 120, [int]$Scale = 3)
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($Src)
$dw = [int]($W * $Scale)
$dh = [int]($H * $Scale)
$bmp = New-Object System.Drawing.Bitmap $dw, $dh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = 'NearestNeighbor'
$g.PixelOffsetMode = 'Half'
$rect = New-Object System.Drawing.Rectangle 0, 0, $dw, $dh
$g.DrawImage($img, $rect, (New-Object System.Drawing.Rectangle $X, $Y, $W, $H), [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
$img.Dispose()
"ok $Out"
