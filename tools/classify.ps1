param(
  [string]$IconsDir = 'icons',
  [string]$OutDir = 'tools/montage',
  [int]$PerSheet = 24,
  [int]$Cell = 220
)

Add-Type -AssemblyName System.Drawing
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$files = Get-ChildItem "$IconsDir\*" -File | Where-Object { $_.Extension -match '^\.(png|jpg|jpeg|webp)$' }

$rows = @()
foreach ($f in $files) {
  $num = 0
  if ($f.BaseName -match '\((\d+)\)') { $num = [int]$matches[1] }
  else { $num = 1000 }
  $sat = 0.0
  try {
    $img = [System.Drawing.Image]::FromFile($f.FullName)
    $small = New-Object System.Drawing.Bitmap 32, 32
    $g = [System.Drawing.Graphics]::FromImage($small)
    $g.DrawImage($img, 0, 0, 32, 32)
    $g.Dispose()
    $sum = 0.0
    $n = 0
    for ($y = 0; $y -lt 32; $y++) {
      for ($x = 0; $x -lt 32; $x++) {
        $c = $small.GetPixel($x, $y)
        if ($c.A -lt 40) { continue }
        $max = [Math]::Max($c.R, [Math]::Max($c.G, $c.B))
        $min = [Math]::Min($c.R, [Math]::Min($c.G, $c.B))
        if ($max -gt 0) { $sum += ($max - $min) / $max }
        $n++
      }
    }
    if ($n -gt 0) { $sat = $sum / $n }
    $small.Dispose()
    $img.Dispose()
  } catch { $sat = -1 }
  $rows += [pscustomobject]@{ Num = $num; Name = $f.Name; Sat = [math]::Round($sat, 3); Full = $f.FullName }
}

$rows = $rows | Sort-Object Num

"--- 饱和度（>0.35 判定为彩色）---"
$rows | ForEach-Object {
  $kind = if ($_.Sat -ge 0.35) { 'COLOR' } elseif ($_.Sat -lt 0) { 'ERR' } else { 'MONO ' }
  '{0,-5} {1,-7} {2,-5} {3}' -f $_.Num, $kind, $_.Sat, $_.Name
}

# 生成图集
$cols = 6
$sheets = [math]::Ceiling($rows.Count / $PerSheet)
for ($s = 0; $s -lt $sheets; $s++) {
  $slice = $rows | Select-Object -Skip ($s * $PerSheet) -First $PerSheet
  $r = [math]::Ceiling($slice.Count / $cols)
  $w = $cols * ($Cell + 10) + 10
  $h = $r * ($Cell + 32) + 10
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::FromArgb(255, 245, 245, 245))
  $g.InterpolationMode = 'HighQualityBicubic'
  $font = New-Object System.Drawing.Font 'Segoe UI', 15, ([System.Drawing.FontStyle]::Bold)
  $brush = [System.Drawing.Brushes]::Black
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 200, 200, 200)), 1

  for ($i = 0; $i -lt $slice.Count; $i++) {
    $it = $slice[$i]
    $cx = 10 + ($i % $cols) * ($Cell + 10)
    $cy = 10 + [math]::Floor($i / $cols) * ($Cell + 32)
    $g.DrawRectangle($pen, $cx, $cy, $Cell, $Cell + 22)
    try {
      $img = [System.Drawing.Image]::FromFile($it.Full)
      $scale = [Math]::Min($Cell / $img.Width, $Cell / $img.Height)
      $dw = [int]($img.Width * $scale)
      $dh = [int]($img.Height * $scale)
      $g.DrawImage($img, $cx + [int](($Cell - $dw) / 2), $cy + [int](($Cell - $dh) / 2), $dw, $dh)
      $img.Dispose()
    } catch {}
    $label = if ($it.Num -ge 1000) { $it.Name } else { '#' + $it.Num }
    $g.DrawString($label, $font, $brush, $cx + 6, $cy + $Cell)
  }

  $g.Dispose()
  $path = Join-Path $OutDir ("sheet{0}.png" -f ($s + 1))
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  "saved $path"
}
