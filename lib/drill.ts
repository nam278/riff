/**
 * Pure repeat-after drill state machine (design spec §7, §8.3, §12.1).
 *
 * Flow:
 *   idle -> listening -> loop -> recording -> reviewing -> (take2) -> rated -> next
 *
 * The reducer only owns navigation. Recording, playback and persistence stay
 * in the side panel; it dispatches events and renders `phase`.
 *
 * Take 1 is diagnostic. `TAKE_HEARD` records that the learner has heard the
 * active take; only then does `RATE` (Đạt = good, Luyện lại = again) apply.
 * Take 2 is optional and follows the same record -> hear gate. `TAKE_SELECTED`
 * resets the gate when the learner switches between take 1 and take 2. Cancel
 * and video changes reset everything; a denied mic lands in `error` and
 * `MIC_GRANTED` resumes the phase that requested it. Only phases that can ask
 * for the mic (recording, reviewing, take 2) react to `MIC_DENIED`; a stale
 * denial from any other phase is ignored.
 */

export type DrillPhase =
  | 'idle'
  | 'listening'
  | 'loop'
  | 'recording'
  | 'reviewing'
  | 'take2'
  | 'rated'
  | 'next'
  | 'error';

/** Đạt = good (move on), Chưa = again (practise again). Not a score. */
export type DrillRating = 'good' | 'again';

export type DrillError = 'mic-denied';

export type DrillTakeNumber = 1 | 2;

export type DrillState = {
  phase: DrillPhase;
  /** Riff currently under the drill. */
  riffId: string | null;
  /** Suggested next riff after rating; null when there is no suggestion. */
  nextRiffId: string | null;
  /** Current take number once a riff leaves listening. */
  take: DrillTakeNumber | null;
  /** True between RECORD_START and TAKE_READY. */
  recordingStarted: boolean;
  /** True once the learner has heard the active take at least once. */
  reviewed: boolean;
  rating: DrillRating | null;
  error: DrillError | null;
  /** Phase to resume after a recoverable error. */
  resumePhase: DrillPhase | null;
};

export type DrillEvent =
  | { type: 'SELECT_RIFF'; riffId: string }
  | { type: 'LISTENING_DONE' }
  | { type: 'LOOP_DONE' }
  | { type: 'RECORD_START' }
  | { type: 'TAKE_READY' }
  | { type: 'TAKE_HEARD' }
  | { type: 'TAKE_SELECTED' }
  | { type: 'TAKE_2' }
  | { type: 'RATE'; rating: DrillRating }
  | { type: 'NEXT'; nextRiffId?: string }
  | { type: 'CANCEL' }
  | { type: 'VIDEO_CHANGED' }
  | { type: 'MIC_DENIED' }
  | { type: 'MIC_GRANTED' };

/**
 * Phases that can request the microphone: take 1 recording, reviewing, and
 * the take 2 arm. A denial anywhere else is stale (for example after the
 * take was rated) and must not hijack the flow.
 */
const MIC_REQUEST_PHASES: ReadonlySet<DrillPhase> = new Set<DrillPhase>([
  'recording',
  'reviewing',
  'take2',
]);

export function createDrillState(): DrillState {
  return {
    phase: 'idle',
    riffId: null,
    nextRiffId: null,
    take: null,
    recordingStarted: false,
    reviewed: false,
    rating: null,
    error: null,
    resumePhase: null,
  };
}

function startListening(riffId: string): DrillState {
  return { ...createDrillState(), phase: 'listening', riffId };
}

/**
 * Reduces one drill event. Invalid or out-of-order events are ignored and
 * return the same state object, so UI code can dispatch optimistically.
 */
export function drillReduce(state: DrillState, event: DrillEvent): DrillState {
  switch (event.type) {
    case 'SELECT_RIFF': {
      const riffId = event.riffId.trim();
      // Do not swap the riff while the recorder owns the current take.
      if (riffId === '' || state.phase === 'recording') {
        return state;
      }
      return startListening(riffId);
    }

    case 'LISTENING_DONE':
      return state.phase === 'listening'
        ? { ...state, phase: 'loop' }
        : state;

    case 'LOOP_DONE':
      return state.phase === 'loop'
        ? {
            ...state,
            phase: 'recording',
            take: 1,
            recordingStarted: false,
            reviewed: false,
          }
        : state;

    case 'RECORD_START':
      if (state.phase === 'take2') {
        return {
          ...state,
          phase: 'recording',
          recordingStarted: true,
          reviewed: false,
        };
      }
      if (state.phase === 'recording' && !state.recordingStarted) {
        return { ...state, recordingStarted: true };
      }
      return state;

    case 'TAKE_READY':
      return state.phase === 'recording' && state.recordingStarted
        ? {
            ...state,
            phase: 'reviewing',
            recordingStarted: false,
            reviewed: false,
          }
        : state;

    case 'TAKE_HEARD':
      return state.phase === 'reviewing' && !state.reviewed
        ? { ...state, reviewed: true }
        : state;

    case 'TAKE_SELECTED':
      return state.phase === 'reviewing' && state.reviewed
        ? { ...state, reviewed: false }
        : state;

    case 'TAKE_2':
      return state.phase === 'reviewing' &&
        state.take === 1 &&
        state.reviewed
        ? {
            ...state,
            phase: 'take2',
            take: 2,
            reviewed: false,
            rating: null,
          }
        : state;

    case 'RATE':
      return state.phase === 'reviewing' && state.reviewed
        ? { ...state, phase: 'rated', rating: event.rating }
        : state;

    case 'NEXT':
      return state.phase === 'rated'
        ? {
            ...state,
            phase: 'next',
            nextRiffId: event.nextRiffId?.trim() || null,
          }
        : state;

    case 'CANCEL':
      return state.phase === 'idle' ? state : createDrillState();

    case 'VIDEO_CHANGED':
      return createDrillState();

    case 'MIC_DENIED':
      return MIC_REQUEST_PHASES.has(state.phase)
        ? {
            ...state,
            phase: 'error',
            error: 'mic-denied',
            resumePhase: state.phase,
            recordingStarted: false,
          }
        : state;

    case 'MIC_GRANTED':
      if (state.phase !== 'error') {
        return state;
      }
      return {
        ...state,
        phase:
          state.resumePhase && state.resumePhase !== 'error'
            ? state.resumePhase
            : 'idle',
        error: null,
        resumePhase: null,
        recordingStarted: false,
      };
  }
}

/**
 * Optional take 2 needs take 1 reviewed, no rating yet, and both the recorder
 * and A/B/A idle. The button and the handler share this decision so a pair
 * already playing can never be recorded over.
 */
export function canStartTake2(input: {
  recorderActive: boolean;
  abaRunning: boolean;
  drillPhase: DrillPhase;
  reviewed: boolean;
  rating: DrillRating | null;
  take: DrillTakeNumber | null;
  takeCount: number;
}): boolean {
  return (
    !input.recorderActive &&
    !input.abaRunning &&
    input.drillPhase === 'reviewing' &&
    input.reviewed &&
    input.rating === null &&
    input.take === 1 &&
    input.takeCount === 1
  );
}
