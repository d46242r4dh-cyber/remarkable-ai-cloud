# User Preferences and Defaults

**Status:** Approved · **Created:** 2026-12-12
**Sources:** Master Specification §4–§5, Stage 1A continuation §4–§5.

All preferences must eventually be configurable. The defaults below apply unless the owner changes them.

## 1. Response defaults

| Preference | Default | Notes |
|---|---|---|
| Study mode | **Adaptive** | Other modes (F26): instant answer, full explanation, tutor, hint, check-my-work, exam preparation |
| Answer detail | **Adaptive** | Concise for simple questions, detailed for complex ones |
| Mistake correction | **Hints first** | Identify the error and give a hint before the full solution. A full solution is given if explicitly requested |

## 2. Activation defaults

| Preference | Default |
|---|---|
| Activation | **Manual** (permanent default) |
| Primary handwritten command | `ANSWER` (uppercase, own line) |
| Lock command | `LOCK AI` |
| Unlock command | `UNLOCK AI` (only in the dedicated **AI Control** notebook) |
| Lock authority | **PC-side lock and unlock controls are authoritative** |
| Lock persistence | Persistent across restarts; missing or corrupt state means locked |
| Exam lock mode | Available, **off** by default |
| Backup activation mechanisms (tags, dedicated notebook) | Available, **disabled** by default |
| Automatic equals-sign assistance (F12 auto) | **Disabled** by default |
| Automatic recalculation (F16) | **Disabled** by default |
| Unsolicited answers | **Never** |
| Automatic solving | **Off** by default |
| Responses per activation | **Exactly one** per newly recognized command |
| After a request | Return to inactive mode |
| Uncertain recognition | **Fail closed** (no action) |

## 3. AI provider defaults

| Preference | Default |
|---|---|
| Cloud AI | **Disabled** |
| Paid AI services | **Not authorized** |
| Cloud approval | **Before every request**, showing exactly what would be sent |
| Silent cloud fallback | **Never** |
| Preferred solutions | Free and local |
| Local AI | Ollama, one model at a time |

## 4. Services and costs

| Preference | Default |
|---|---|
| reMarkable Connect | Not required; development proceeds without it; its value is investigated later |
| Recurring costs | Require separate approval |

## 5. Proposed `config/default.json` (Stage 1B onward)

```json
{
  "activation": { "mode": "manual", "command": "ANSWER", "lock": "LOCK AI", "unlock": "UNLOCK AI",
                  "unlockNotebook": "AI Control", "backupMechanisms": false, "examLock": false },
  "smartMath": { "autoEqualsSign": false, "autoRecalculate": false },
  "tutor": { "studyMode": "adaptive", "answerDetail": "adaptive", "mistakeCorrection": "hints-first" },
  "cloud": { "enabled": false, "approval": "per-request", "paidAllowed": false },
  "learningMemory": { "enabled": false }
}
```

Learning memory (F27) is opt-in, as stated in the specification ("optional local record"), so its default is off.
