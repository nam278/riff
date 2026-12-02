/**
 * Synthetic caption fixtures modelled on real YouTube timedtext payloads.
 * No network calls in tests (ticket #3).
 */

export const MANUAL_SRV3 = `<?xml version="1.0" encoding="utf-8" ?>
<timedtext format="3">
<body>
<p t="0" d="1200"><s>Welcome</s> <s>back.</s></p>
<p t="1200" d="1400"><s>Today</s> <s>we&#39;re</s> <s>talking</s> <s>about</s> <s>rock &amp; roll.</s></p>
<p t="2600" d="900" a="1"></p>
<p t="3500" d="1500"><s>It</s> <s>changed</s> <s>everything.</s></p>
<p t="5000" d="1800"><s>Ready?</s></p>
</body>
</timedtext>`;

export const ASR_SRV3 = `<?xml version="1.0" encoding="utf-8" ?>
<timedtext format="3">
<body>
<p t="0" d="1600"><s>so</s> <s>today</s> <s>i</s> <s>want</s> <s>to</s> <s>talk</s></p>
<p t="1600" d="1500"><s>about</s> <s>something</s> <s>important</s></p>
<p t="3100" d="1300"><s>that</s> <s>changed</s> <s>how</s> <s>i</s> <s>work</s></p>
<p t="4400" d="1700"><s>and</s> <s>why</s> <s>it</s> <s>matters</s></p>
<p t="6100" d="1900"><s>so</s> <s>let</s> <s>me</s> <s>explain</s></p>
<p t="8000" d="1600"><s>the</s> <s>whole</s> <s>idea</s></p>
</body>
</timedtext>`;

/** ASR json3 rolling windows: later events repeat the tail of earlier text. */
export const ASR_JSON3_ROLLING = `{
  "wireMagic": "pb3",
  "events": [
    null,
    { "tStartMs": 0, "dDurationMs": 1119069, "id": 1 },
    { "tStartMs": 0, "dDurationMs": 2500, "segs": [{ "utf8": "hello" }] },
    { "tStartMs": 1000, "dDurationMs": 2500, "segs": [{ "utf8": "hello" }, { "utf8": " world" }] },
    { "tStartMs": 2000, "dDurationMs": 2500, "segs": [{ "utf8": "hello world how" }] },
    { "tStartMs": 3000, "dDurationMs": 2500, "segs": [{ "utf8": "how are you" }] },
    { "tStartMs": 4000, "aAppend": 1, "segs": [{ "utf8": "\\n" }] },
    { "tStartMs": 4500, "dDurationMs": 3000, "segs": [{ "utf8": "are you ready" }] },
    { "tStartMs": 6000, "dDurationMs": 2000, "segs": [{ "utf8": "i am ready" }] }
  ]
}`;

/** json3 events without dDurationMs; ends must still come from the next start. */
export const ASR_JSON3_MISSING_DURATION = `{
  "events": [
    { "tStartMs": 0, "segs": [{ "utf8": "no duration" }] },
    { "tStartMs": 1500, "segs": [{ "utf8": "still works" }] },
    { "tStartMs": 3000, "segs": [{ "utf8": "last cue" }] }
  ]
}`;

/** json3 duration is display time, not playback end: a long dDurationMs must lose to the next start. */
export const ASR_JSON3_LONG_DISPLAY_DURATION = `{
  "events": [
    { "tStartMs": 0, "dDurationMs": 9000, "segs": [{ "utf8": "first" }] },
    { "tStartMs": 2000, "dDurationMs": 9000, "segs": [{ "utf8": "second" }] }
  ]
}`;

/** The same words genuinely repeat after a gap; non-overlapping windows must both survive. */
export const ASR_JSON3_REPEATED_PHRASE = `{
  "events": [
    { "tStartMs": 0, "dDurationMs": 1000, "segs": [{ "utf8": "we go again" }] },
    { "tStartMs": 10000, "dDurationMs": 1000, "segs": [{ "utf8": "we go again" }] }
  ]
}`;

/** Repeated phrase with no dDurationMs: a missing display duration must not imply overlap. */
export const ASR_JSON3_REPEATED_PHRASE_NO_DURATION = `{
  "events": [
    { "tStartMs": 0, "segs": [{ "utf8": "we go again" }] },
    { "tStartMs": 10000, "segs": [{ "utf8": "we go again" }] }
  ]
}`;

/** A shrinking window drops its tail then grows a new one; the prefix is not new text. */
export const ASR_JSON3_PREFIX_SHRINK = `{
  "events": [
    { "tStartMs": 0, "dDurationMs": 3000, "segs": [{ "utf8": "alpha beta gamma" }] },
    { "tStartMs": 1000, "dDurationMs": 3000, "segs": [{ "utf8": "alpha beta" }] },
    { "tStartMs": 2000, "dDurationMs": 3000, "segs": [{ "utf8": "alpha beta delta" }] }
  ]
}`;

export const EMPTY_SRV3 = `<?xml version="1.0" encoding="utf-8" ?>
<timedtext format="3"><body></body></timedtext>`;
