// E3b: bridge from Node to the Windows built-in recognition APIs. Synthetic data, plus (E3c,
// owner-authorized) the one real E2 PDF through scripts/e3c/realRecognition.ts, locally only.
//
// Development tooling, NOT production code: production modules may not start
// processes (tests/unit/productionSafety.test.ts allows node:child_process only
// in device/windowsRouteQuery.ts). Promoting a Windows engine to production
// needs an approved exception to that rule.
//
// One PowerShell process per call; fixed script; request on stdin as JSON; one
// JSON object back on stdout. No files are written, no network is used, nothing
// is installed. The child is stopped if available memory falls below the floor
// or the deadline passes. There are no retries.

import { spawn } from 'node:child_process';
import os from 'node:os';

export const MEMORY_FLOOR_MB = 300;

// Windows PowerShell 5.1 script. Reads one JSON request; writes one JSON object.
const SCRIPT = String.raw`
param([string]$req)
$ErrorActionPreference = 'Stop'
$total = [Diagnostics.Stopwatch]::StartNew()
$o = [ordered]@{ ok = $true; stage = 'init' }
function T($m) { [Console]::Error.WriteLine('@' + $total.ElapsedMilliseconds + ' ' + $m) }
T 'script start'
function ToJson($x) {
  $j = ConvertTo-Json -InputObject $x -Depth 12 -Compress
  return [regex]::Replace($j, '[^\x00-\x7F]', { param($m) '\u{0:x4}' -f [int][char]$m.Value })
}
function Deflate([byte[]]$b) {
  $ms = New-Object IO.MemoryStream
  $ds = New-Object IO.Compression.DeflateStream($ms, [IO.Compression.CompressionMode]::Compress)
  $ds.Write($b, 0, $b.Length); $ds.Dispose()
  return [Convert]::ToBase64String($ms.ToArray())
}
function Inflate([string]$s) {
  $in = New-Object IO.MemoryStream(,[Convert]::FromBase64String($s))
  $ds = New-Object IO.Compression.DeflateStream($in, [IO.Compression.CompressionMode]::Decompress)
  $ms = New-Object IO.MemoryStream
  $ds.CopyTo($ms); $ds.Dispose()
  return ,$ms.ToArray()
}
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Foundation.IAsyncAction, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
  $null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
  $null = [Windows.UI.Input.Inking.InkRecognizerContainer, Windows.UI.Input.Inking, ContentType = WindowsRuntime]
  $methods = [System.WindowsRuntimeSystemExtensions].GetMethods()
  $asOp = $methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1' } | Select-Object -First 1
  $asAct = $methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
  function Await($op, [Type]$t) { $task = $asOp.MakeGenericMethod($t).Invoke($null, @($op)); if (-not $task.Wait(60000)) { throw 'async-timeout' }; return $task.Result }
  function AwaitAct($op) { $task = $asAct.Invoke($null, @($op)); if (-not $task.Wait(60000)) { throw 'async-timeout' } }
  T 'types loaded'
  $r = ConvertFrom-Json $req
  T 'request parsed'
  $o.env = [ordered]@{ os = [Environment]::OSVersion.VersionString; ps = $PSVersionTable.PSVersion.ToString(); apartment = [Threading.Thread]::CurrentThread.GetApartmentState().ToString() }
  $ocrEngine = $null
  if ($r.ocrLang) { $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language($r.ocrLang))) }
  function Ocr($sb) {
    $t = [Diagnostics.Stopwatch]::StartNew()
    T 'ocr recognize'
    $res = Await ($ocrEngine.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
    T ('ocr awaited, lines ' + $res.Lines.Count)
    T 'ocr lines start'
    $lines = @(foreach ($l in $res.Lines) { [ordered]@{ text = $l.Text; words = @(foreach ($w in $l.Words) { $b = $w.BoundingRect; [ordered]@{ text = $w.Text; rect = @($b.X, $b.Y, $b.Width, $b.Height) } }) } })
    T 'ocr lines built'
    return [ordered]@{ ms = $t.ElapsedMilliseconds; lines = $lines }
  }
  if ($r.probe) {
    $o.stage = 'probe'; T 'probe'
    $o.ocrLanguages = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag })
    $o.ocrMaxImageDimension = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
    T 'ocr languages'
    $o.inkRecognizers = @(([Windows.UI.Input.Inking.InkRecognizerContainer]::new()).GetRecognizers() | ForEach-Object { $_.Name })
    T 'ink recognizers listed'
    try { $rz = New-Object -ComObject msinkaut.InkRecognizers; $o.comRecognizers = @(for ($i = 0; $i -lt $rz.Count; $i++) { $rz.Item($i).Name }) } catch { $o.comRecognizers = 'unavailable: ' + $_.Exception.Message }
  }
  if ($r.ink) {
    $o.stage = 'ink'; T 'ink'
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $irc = [Windows.UI.Input.Inking.InkRecognizerContainer]::new()
    $chosen = $null
    if ($r.ink.prefer) { foreach ($x in $irc.GetRecognizers()) { if ($x.Name -like ('*' + $r.ink.prefer + '*')) { $chosen = $x; break } } }
    if ($chosen) { $irc.SetDefaultRecognizer($chosen) }
    $builder = New-Object Windows.UI.Input.Inking.InkStrokeBuilder
    $jobsOut = New-Object System.Collections.ArrayList
    foreach ($job in $r.ink.jobs) {
      $t0 = $sw.ElapsedMilliseconds
      $cont = New-Object Windows.UI.Input.Inking.InkStrokeContainer
      $ids = @{}
      $k = 0
      foreach ($pts in $job.strokes) {
        $list = New-Object 'System.Collections.Generic.List[Windows.Foundation.Point]'
        for ($i = 0; $i -lt $pts.Count; $i += 2) { $list.Add((New-Object Windows.Foundation.Point([double]$pts[$i], [double]$pts[$i + 1]))) }
        $s = $builder.CreateStroke($list)
        $cont.AddStroke($s)
        $ids[[string]$s.Id] = $k
        $k++
      }
      T ('ink recognize ' + $job.id)
      $res = @(Await ($irc.RecognizeAsync($cont, [Windows.UI.Input.Inking.InkRecognitionTarget]::All)) ([System.Collections.Generic.IReadOnlyList[Windows.UI.Input.Inking.InkRecognitionResult]]))
      $words = New-Object System.Collections.ArrayList
      foreach ($w in $res) {
        $b = $w.BoundingRect
        $st = @($w.GetStrokes() | ForEach-Object { $ids[[string]$_.Id] })
        $null = $words.Add([ordered]@{ candidates = @($w.GetTextCandidates()); rect = @($b.X, $b.Y, $b.Width, $b.Height); strokes = $st })
      }
      $null = $jobsOut.Add([ordered]@{ id = $job.id; ms = $sw.ElapsedMilliseconds - $t0; words = @($words) })
    }
    $o.ink = [ordered]@{ recognizer = $(if ($chosen) { $chosen.Name } else { 'default' }); ms = $sw.ElapsedMilliseconds; jobs = @($jobsOut) }
  }
  if ($r.pdf) {
    $o.stage = 'pdf'; T 'pdf'
    $bytes = [Convert]::FromBase64String($r.pdf.data)
    $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream((New-Object IO.MemoryStream(,$bytes)))
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($ras)) ([Windows.Data.Pdf.PdfDocument])
    $loadMs = $sw.ElapsedMilliseconds
    # The renderer sizes output in DIPs times the display scale: calibrate once so requested pixel sizes come out exact.
    $p0 = $doc.GetPage(0)
    $copt = New-Object Windows.Data.Pdf.PdfPageRenderOptions
    $copt.DestinationWidth = 1000
    $copt.DestinationHeight = [uint32][math]::Round(1000 * $p0.Size.Height / $p0.Size.Width)
    $cst = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    AwaitAct ($p0.RenderToStreamAsync($cst, $copt))
    $cdec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($cst)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $scale = $cdec.PixelWidth / 1000.0
    $cst.Dispose()
    $calMs = $sw.ElapsedMilliseconds - $loadMs
    T ('pdf scale ' + $scale)
    $renders = New-Object System.Collections.ArrayList
    foreach ($q in $r.pdf.renders) {
      $t0 = $sw.ElapsedMilliseconds
      $page = $doc.GetPage([uint32]$q.page)
      $opt = New-Object Windows.Data.Pdf.PdfPageRenderOptions
      $opt.DestinationWidth = [uint32][math]::Round($q.width / $scale)
      $opt.DestinationHeight = [uint32][math]::Round($q.height / $scale)
      $st = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
      T 'pdf render'
      AwaitAct ($page.RenderToStreamAsync($st, $opt))
      T 'pdf rendered'
      $renderMs = $sw.ElapsedMilliseconds - $t0
      $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($st)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $item = [ordered]@{ page = $q.page; width = $dec.PixelWidth; height = $dec.PixelHeight; sizeDip = @($page.Size.Width, $page.Size.Height); renderMs = $renderMs }
      if ($q.pixels) {
        $tr = New-Object Windows.Graphics.Imaging.BitmapTransform
        $pd = Await ($dec.GetPixelDataAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore, $tr, [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.PixelDataProvider])
        $px = $pd.DetachPixelData()
        $item.bgraDeflate = Deflate $px
      }
      if ($q.ocr) {
        $sb = Await ($dec.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied)) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $item.ocr = Ocr $sb
        $sb.Dispose()
      }
      $st.Dispose()
      $null = $renders.Add($item)
    }
    $o.pdf = [ordered]@{ pageCount = $doc.PageCount; loadMs = $loadMs; displayScale = $scale; calibrationMs = $calMs; renders = @($renders) }
  }
  if ($r.ocr) {
    $o.stage = 'ocr'; T 'ocr'
    $imgs = New-Object System.Collections.ArrayList
    foreach ($im in $r.ocr.images) {
      $g = Inflate $im.gray8Deflate
      $buf = [System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($g)
      $g8 = [Windows.Graphics.Imaging.SoftwareBitmap]::CreateCopyFromBuffer($buf, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8, [int]$im.width, [int]$im.height)
      # Converted to Bgra8 (works, as for rendered PDFs); an early Gray8 OCR attempt did not finish.
      $sb = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($g8, [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied)
      $g8.Dispose()
      $res = Ocr $sb
      T 'ocr returned'
      $sb.Dispose()
      T 'bitmap disposed'
      $null = $imgs.Add([ordered]@{ id = $im.id; ms = $res.ms; lines = $res.lines })
    }
    $o.ocr = [ordered]@{ images = @($imgs) }
  }
  $o.stage = 'done'
  T 'stages done'
} catch {
  $o.ok = $false
  $e = $_.Exception
  while ($e.InnerException) { $e = $e.InnerException }
  $o.error = $e.GetType().Name + ': ' + $e.Message
}
$o.totalMs = $total.ElapsedMilliseconds
$o.peakWorkingSetMB = [math]::Round([Diagnostics.Process]::GetCurrentProcess().PeakWorkingSet64 / 1MB, 1)
T 'serializing'
$json = ToJson $o
T ('serialized ' + $json.Length)
[Console]::Out.Write('@@E3B@@' + $json + '@@END@@')
[Console]::Out.Flush()
T 'written'
`;

// Reads "<base64 script>\n<json request>" from stdin and runs the script with the request.
const BOOT = "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Console]::Error.WriteLine('@boot');$i=[Console]::In.ReadToEnd();[Console]::Error.WriteLine('@boot read ' + $i.Length);$n=$i.IndexOf([char]10);" +
  "$s=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($i.Substring(0,$n).Trim()));" +
  "& ([ScriptBlock]::Create($s)) $i.Substring($n+1) | Out-Null";

export interface BridgeRun {
  readonly result: any;
  readonly wallMs: number;
  /** Lowest available physical memory seen while the child ran (MB). */
  readonly minAvailableMb: number;
  /**
   * 'normal', or 'stopped-after-result': the child delivered its complete result but
   * did not exit within the grace period, so the bridge stopped it. Observed when
   * discovery, ink, PDF and OCR all ran in one process (shutdown hang).
   */
  readonly exit: 'normal' | 'stopped-after-result';
}

const EXIT_GRACE_MS = 2000;

const availableMb = () => os.freemem() / 1048576;

export function runWinRt(request: object, opts: { timeoutMs?: number; floorMb?: number; apartment?: 'MTA' | 'STA' } = {}): Promise<BridgeRun> {
  const floor = opts.floorMb ?? MEMORY_FLOOR_MB;
  const timeoutMs = opts.timeoutMs ?? 120_000;
  if (availableMb() < floor) return Promise.reject(new Error(`stop: available memory ${availableMb().toFixed(0)} MB < ${floor} MB`));
  const root = process.env.SystemRoot ?? process.env.windir ?? 'C:\\Windows';
  const exe = `${root}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
  const boot = Buffer.from(BOOT, 'utf16le').toString('base64');
  const t0 = performance.now();
  return new Promise((resolve, reject) => {
    let done = false;
    let minAvail = availableMb();
    // MTA: in Windows PowerShell's default STA, a second OCR call in one process never completed.
    const apartment = opts.apartment === 'STA' ? [] : ['-MTA'];
    const child = spawn(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', ...apartment, '-EncodedCommand', boot], { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let err = '';
    let parsed: unknown;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const finish = (e: Error | null, value?: BridgeRun) => {
      if (done) return;
      done = true;
      clearInterval(watch);
      clearTimeout(deadline);
      clearTimeout(grace);
      if (e !== null) reject(e); else resolve(value!);
    };
    const stop = (reason: string) => { child.kill(); finish(new Error(`${reason}; last markers: ${err.trim().split(/\r?\n/).slice(-4).join(' | ')}`)); };
    const watch = setInterval(() => {
      const a = availableMb();
      minAvail = Math.min(minAvail, a);
      if (a < floor) stop(`stop: available memory ${a.toFixed(0)} MB < ${floor} MB (child stopped)`);
    }, 200);
    const deadline = setTimeout(() => stop(`stop: deadline ${timeoutMs} ms passed (child stopped)`), timeoutMs);
    const deliver = (exit: BridgeRun['exit']) => {
      clearTimeout(grace);
      finish(null, { result: parsed, wallMs: performance.now() - t0, minAvailableMb: minAvail, exit });
    };
    child.stdout.on('data', (c: Buffer) => {
      out.push(c);
      if (parsed !== undefined) return;
      const text = Buffer.concat(out).toString('utf8');
      const at = text.indexOf('@@E3B@@');
      const end = text.indexOf('@@END@@');
      if (at < 0 || end < 0) return;
      try {
        parsed = JSON.parse(text.slice(at + 7, end));
      } catch (e) {
        stop(`unparseable result: ${(e as Error).message}`);
        return;
      }
      clearTimeout(deadline);
      grace = setTimeout(() => { child.kill(); deliver('stopped-after-result'); }, EXIT_GRACE_MS);
    });
    child.stderr.on('data', (c: Buffer) => { err += c.toString('utf8'); });
    child.on('error', (e) => finish(e));
    child.stdin.on('error', () => { /* child ended early; reported on close */ });
    child.on('close', (code) => {
      if (parsed !== undefined) { deliver('normal'); return; }
      finish(new Error(`no result (exit ${code}): ${err.trim().split(/\r?\n/).slice(-4).join(' | ').slice(0, 400)}`));
    });
    child.stdin.end(Buffer.from(Buffer.from(SCRIPT, 'utf8').toString('base64') + '\n' + JSON.stringify(request), 'utf8'));
  });
}

/** Watches available memory and timer lag for `seconds`; throws (stop) below the floor or if the system stalls. */
export async function observeStability(seconds = 30, floorMb = MEMORY_FLOOR_MB): Promise<{ minMb: number; maxMb: number; maxLagMs: number }> {
  let minMb = Infinity, maxMb = 0, maxLagMs = 0;
  let last = performance.now();
  for (let i = 0; i < seconds; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const now = performance.now();
    maxLagMs = Math.max(maxLagMs, now - last - 1000);
    last = now;
    const a = availableMb();
    minMb = Math.min(minMb, a);
    maxMb = Math.max(maxMb, a);
    if (a < floorMb) throw new Error(`stop: available memory ${a.toFixed(0)} MB < ${floorMb} MB during the stability check`);
  }
  if (maxLagMs > 1000) throw new Error(`stop: timer lag ${maxLagMs.toFixed(0)} ms during the stability check (system not responsive)`);
  return { minMb, maxMb, maxLagMs };
}

/** Node's own peak resident set (MB), as reported by the OS. */
export const nodePeakMb = () => process.resourceUsage().maxRSS / 1024;
