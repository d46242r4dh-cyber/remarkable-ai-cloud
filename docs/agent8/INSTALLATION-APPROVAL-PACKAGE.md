# Installation approval package (Agent 8, R8.7)

**Status:** prepared only. Nothing was downloaded, installed or run. Every item below is a **separate owner
approval**, and each is requested only when the step before it has passed. The architecture is in
[RECOGNITION-FALLBACK-READINESS.md](RECOGNITION-FALLBACK-READINESS.md) §1.

**Where the pins come from:** public registry metadata read on 2026-12-15:
- the NuGet catalog (`api.nuget.org`): package size and SHA-512 of the `.nupkg`;
- the PyPI JSON API: wheel size and SHA-256.

Facts behind blocked hosts are marked [U] and are recorded at download: download.myscript.com, huggingface.co and
MyScript's developer documentation.

| Package | What | When to request it |
|---|---|---|
| **A** | MyScript iink 4.6: primary engine for text and maths | Now, after owner approval 1 of RECOGNITION-RECOVERY.md §10 |
| **B** | Windows ink: text fallback | Nothing to install (D3) |
| **C** | UniMERNet-T, int8 ONNX: lightweight maths fallback | Only when its trigger is met (§3) |
| **D** | Uni-MuMER 2B: alternate maths model | Not on this laptop now (§4) |

## 0. Rules for every package

1. **Source.** Download only from the source named, at the exact version. Stop at the first failure, with no
   retries.
2. **Hashes.**
   - Check the size and hash **before** unpacking anything.
   - NuGet: `Get-FileHash -Algorithm SHA512 <file>` must equal the listed SHA-512 (hex, case ignored).
   - Where a hash is [U], record the SHA-256 at download in the install record, before first use.
3. **Unpacking.** Unpack packages by hand as zip archives. No package manager and no install script runs.
4. **Install record.** Write one file listing every artifact: source, version, size and hash. It goes in the
   private recognition folder. Its SHA-256 is part of the frozen configuration (`configHash`).
5. **Location.** Engine files go in a folder Agent 1 chooses, outside any synced folder. Use the same check as for
   acceptance files (Agent 6 S8 P-2).
6. **Data.** Synthetic strokes only until a held-out run is approved. No notebook data may be on the helper's path
   during activation or testing.
7. **Resources.** One engine at a time. Memory admission: available ≥ 300 MB + 50 MB + declared peak (Agent 7).
8. **Network.** No network during recognition, except package A's one activation window.

## 1. Package A: MyScript iink 4.6 (primary)

| # | Approval | Exact item | Size | Check |
|---|---|---|---|---|
| A1 | Account and terms | The owner registers on MyScript's developer portal under their own identity and accepts Developer T&C V.9. They then create the application certificate | — | The certificate is a credential: never in the repository |
| A2 | Runtime download | NuGet **`MyScript.InteractiveInk.Wpf` 4.6.0** (published 2026-12-07) from `https://api.nuget.org/v3-flatcontainer/myscript.interactiveink.wpf/4.6.0/myscript.interactiveink.wpf.4.6.0.nupkg` | 20,544,305 bytes | SHA-512 in §5. The package requires licence acceptance (`LICENSE.md`) |
| A3 | Recognition assets | From `https://download.myscript.com/iink/recognitionAssets_iink_4.6/`, the base URL in MyScript's own `getRecognitionAssets.ps1` [P]: `myscript-iink-recognition-text-en_US.zip`, `myscript-iink-recognition-math2.zip`. For dev comparison only (D8): `myscript-iink-recognition-raw-content2.zip` | [U] | Record the SHA-256 of each [U] |
| A4 | .NET Framework check | Read-only: `HKLM\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full`, value `Release` ≥ 533320 [E] | — | Installing it, if missing, is a separate approval |
| A5 | Activation window | One network window for certificate activation, with synthetic strokes only. Afterwards, either an outbound firewall rule for the helper or zero connections recorded per run. Agent 6 reviews | — | Offline synthetic recognition still works afterwards |
| A6 | First run | Declared peak 500 MB. Start only with ≥ 850 MB available. Measure, then re-declare at the measured peak + 25% | — | Agent 7 R3/R4 |

**Notes:**
- **en_CA (D2):** use `myscript-iink-recognition-text-en_CA.zip` if MyScript offers it [U]; otherwise en_US.
- **Not needed:** `math` (version 1), `diagram` and `raw-content` (version 1).
- **`myscript-iink-handwriting-recognition.zip`:** only if the Recognizer configuration requires it. Its purpose is
  [U], because the documentation is blocked here.

**Files used from the package (x64 only):**
- `lib/net481/x64/MyScript.IInk.dll`: 878,568 bytes. The helper references only this assembly, without any WPF user
  interface [E].
- 11 native DLLs in `build/x64/`, 52,538,616 bytes in all. The largest are `iink.dll` (21,335,016) and
  `MyScriptMLOrt.dll` (17,661,928).
- Third-party notices are in `licenses/third_part/`, including ONNX Runtime, SymEngine and Boost.

**Disk:** 20.5 MB package and about 53 MB unpacked. Asset sizes are [U].

**Licence** (RECOGNITION-RECOVERY.md §6):
- For development and testing only, with 25 runtime licences for internal evaluation.
- Ink is processed locally.
- Activation needs one connection to MyScript's certificate server.
- **Daily use** needs either MyScript's written confirmation that one personal installation is covered, or a
  licence (price [U]).

**The helper** (Agent 1, RECOGNITION-RECOVERY.md §7D.4) speaks Agent 2's protocol v1 as `stroke-native`. Agent 8's
reference runner is `benchmarks/agent8/adapter/processRunner.ts`.

## 2. Package B: Windows ink (text fallback)

Nothing to install. It is built (Agent 1 E3b) and authorized per run under D3. Measured at 182–187 MB [R]; declared
250 MB; it starts with ≥ 600 MB available.

## 3. Package C: lightweight maths fallback, UniMERNet-T (conditional)

**Trigger.** Request package C only when both hold:
- MyScript is refused, or it fails A4, A5 or A13 on dev data;
- the owner prefers a maths reader to typing maths lines. Until then, maths lines are unread and the PC asks for
  them to be typed.

| # | Approval | Exact item | Size | Check |
|---|---|---|---|---|
| C1 | Weights download, **in a disposable preparation environment only**, never on the laptop | `wanderkid/unimernet_tiny`, the official link in the UniMERNet README [P], at the commit current on the day. Mirror: ModelScope `wanderkid/unimernet_tiny` [P] | 441 MB [P] | Record the commit and the SHA-256 of every file [U]. Read the model card's licence first [U] |
| C2 | Preparation environment | Python 3.10 with `unimernet` **0.2.3** from PyPI (`unimernet-0.2.3-py3-none-any.whl`, Apache-2.0 [P]). That release pins `transformers==4.42.4` and torch ≥ 2.2.2 [P]. Add `onnx` and `onnxruntime` 1.32.0 for quantization | Wheel 2,260,247 bytes | Wheel SHA-256 in §5 |
| C3 | Conversion | Export the encoder and the decoder to ONNX (opset 17), then quantize dynamically to int8. Parity check: the int8 model's LaTeX must equal the PyTorch model's on the committed synthetic maths, rendered from synthetic strokes | Output ≈ 110–160 MB [E] | Outputs: `encoder.int8.onnx`, `decoder.int8.onnx`, `tokenizer.json`, and a manifest with their SHA-256. Only these reach the laptop |
| C4 | Runtime on the laptop | The six NuGet packages in §5, unpacked by hand | 186.2 MB of packages; about 21 MB used | SHA-512 in §5 |
| C5 | Helper | Agent 1: a .NET Framework 4.8.1 x64 console helper on the CPU. It uses protocol v1 (a model id from Agent 2), one session per document, and greedy decoding up to 512 tokens. Maths lines are rendered black on white, 128–256 px high (RECOGNITION-RECOVERY.md §7E.3) | — | `benchmarks/agent8/adapter` contract tests |
| C6 | First run | Declared peak 450 MB [E]. Start only with ≥ 800 MB available. Measure, then re-declare | — | Agent 7 R3/R4 |
| C7 | Dev evaluation | A4, A5, A12 and A13 on dev data only | — | Keep the model only if dev reaches A4 ≥ 0.50 and A13 ≤ 0.05. An unread line never misleads, so a reader must beat that |

**Files used from the ONNX Runtime package:**
- `runtimes/win-x64/native/onnxruntime.dll` (20,602,168 bytes) and `onnxruntime_providers_shared.dll` (21,816
  bytes);
- the managed `Microsoft.ML.OnnxRuntime.dll` from `lib/netstandard2.0` of the Managed package, with its four
  `System.*` facades.

**Why NuGet and not npm:**
- npm `onnxruntime-node` 1.31.1 is 307,626,018 bytes unpacked;
- it depends on `adm-zip` and `global-agent`;
- it runs an install script (`node ./script/install`).

The NuGet packages run nothing when unpacked by hand.

## 4. Package D: Uni-MuMER 2B (alternate; not on this laptop now)

Its 900 MB declared host peak needs 1,250 MB available, which this laptop does not reach (Agent 7 RH). Request it
only when all of these hold:
- Its declared host peak (measured + 25%) is 850 MB or less, or a machine with more memory is used.
- Ollama residency control (`keep_alive: 0`) is implemented (Agents 2 and 7).
- Package C failed its dev evaluation.
- The weights card has been read. Never use the Qwen2.5-VL-3B variant: its base has a non-commercial research
  licence [S].

The steps are in RECOGNITION-RECOVERY.md §7E. Its packaging route is [U].

## 5. Exact pins

**NuGet** (SHA-512 of the `.nupkg`, hex):

| Package | Version | Bytes | Published | Licence | SHA-512 |
|---|---|---|---|---|---|
| `MyScript.InteractiveInk.Wpf` (A2) | 4.6.0 | 20,544,305 | 2026-12-07 | MyScript, `LICENSE.md`, acceptance required | `F5A7150E37734E57C41CEC0E3CA52E0154D185E96918F16E013E5F14E5856E62E990B70A3D5DB4A2E9F393049706351FF7502037419E0EE6B80BD2EF33AEECD7` |
| `Microsoft.ML.OnnxRuntime` (C4) | 1.32.0 | 184,391,411 | 2026-11-13 | MIT [S] | `7E3D8FF6CE68DACE4CBF0C1D0E2085E1FAF05D425E77580B875C1BD22802527A276EBBDFA07326005B5A8FD6AD8186C17E5710B44DC543ACC6BFFB3BE45404B1` |
| `Microsoft.ML.OnnxRuntime.Managed` (C4) | 1.32.0 | 1,045,776 | 2026-11-13 | MIT [S] | `19DA0E77D4CE38DBD5E5B89377728B7F93CB247CA3077821D79AEB0E9C611908D3FAA265F187790B5B4DDA5AAB616DDFF993656D96C631AB8F7D93E277E98D29` |
| `System.Memory` (C4) | 4.5.5 | 208,978 | 2022-05-26 | MIT (.NET) | `E8C8E536C97B94AC3443C940B30DAD43CF6E97DC7A8C3D989371048FE74E168606384F5E0143BDC0D86F7783BF9FDEE8417964CB3A8A5D752713E90B125172DC` |
| `System.Buffers` (C4) | 4.5.1 | 93,737 | 2020-03-24 | MIT (.NET) | `80DA6158E55B9BCF7E0B5E6379B9CF45A632914F037B53C5BF5609576E3CD7821F7861956B73D74470D2D0C2E56DD235A5EF4CA6FFE7E192B820DC2D023AAFF2` |
| `System.Numerics.Vectors` (C4) | 4.5.0 | 382,792 | 2018-05-29 | MIT (.NET) | `9C04EC0530F608AAF801837A791B33857E2CA6D2265A6049C01FD4E972825967E709CAD3070F174829B7400F608E9A641D3AFC3A45D4636D4C47DD43DD0657B3` |
| `System.Runtime.CompilerServices.Unsafe` (C4) | 4.5.3 | 102,160 | 2020-03-24 | MIT (.NET) | `765D87D36A7B7415DEE5B6CBD3A08EAD9762915FBFACFAD8A205A78D4A187CEC6677DA2407F7F7C2D1B55FE9F8C0257925C9B0BC193D402972C323979678BAAB` |

**Dependencies:**
- `MyScript.InteractiveInk.Wpf` 4.6.0 has none. Its target is .NET Framework 4.8.1.
- `Microsoft.ML.OnnxRuntime` needs `Microsoft.ML.OnnxRuntime.Managed`.
- On .NET Framework, the Managed package's netstandard2.0 build needs `System.Memory` ≥ 4.5.5.
- `System.Memory` needs `System.Buffers` ≥ 4.5.1, `System.Numerics.Vectors` ≥ 4.5.0 and
  `System.Runtime.CompilerServices.Unsafe` ≥ 4.5.3.

**PyPI** (preparation environment only, never the laptop):

| Wheel | Bytes | SHA-256 |
|---|---|---|
| `unimernet-0.2.3-py3-none-any.whl` (C2) | 2,260,247 | `538ebb3313bbb44f20778326696c8ba4dc6ba2dec28cc8baf225b44ae429f0ad` |

**Recorded at download [U]:**
- the MyScript assets (A3);
- the UniMERNet-T weights and their commit (C1);
- the conversion outputs (C3).
