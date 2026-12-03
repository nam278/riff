import { describe, expect, it } from 'vitest';

import {
  createDrillState,
  drillReduce,
  type DrillEvent,
  type DrillState,
} from '@/lib/drill';

function apply(state: DrillState, ...events: DrillEvent[]): DrillState {
  return events.reduce(drillReduce, state);
}

const selected = (riffId = 'seg_0'): DrillState =>
  apply(createDrillState(), { type: 'SELECT_RIFF', riffId });

const inLoop = (): DrillState =>
  apply(selected(), { type: 'LISTENING_DONE' });

const armedForTake1 = (): DrillState =>
  apply(inLoop(), { type: 'LOOP_DONE' });

const recordingTake1 = (): DrillState =>
  apply(armedForTake1(), { type: 'RECORD_START' });

const reviewingTake1 = (): DrillState =>
  apply(recordingTake1(), { type: 'TAKE_READY' });

const heardTake1 = (): DrillState =>
  apply(reviewingTake1(), { type: 'TAKE_HEARD' });

describe('drillReduce', () => {
  it('runs the repeat-after happy path from select to next', () => {
    let state = createDrillState();
    expect(state.phase).toBe('idle');
    expect(state.riffId).toBeNull();

    state = apply(state, { type: 'SELECT_RIFF', riffId: 'seg_1200' });
    expect(state.phase).toBe('listening');
    expect(state.riffId).toBe('seg_1200');

    state = apply(state, { type: 'LISTENING_DONE' });
    expect(state.phase).toBe('loop');

    state = apply(state, { type: 'LOOP_DONE' });
    expect(state.phase).toBe('recording');
    expect(state.take).toBe(1);
    expect(state.recordingStarted).toBe(false);

    state = apply(state, { type: 'RECORD_START' });
    expect(state.phase).toBe('recording');
    expect(state.recordingStarted).toBe(true);

    state = apply(state, { type: 'TAKE_READY' });
    expect(state.phase).toBe('reviewing');
    expect(state.take).toBe(1);
    expect(state.reviewed).toBe(false);

    // "Đạt/Chưa" is only valid after the learner has reviewed the take.
    const beforeReview = state;
    state = apply(state, { type: 'RATE', rating: 'good' });
    expect(state).toBe(beforeReview);

    state = apply(state, { type: 'TAKE_HEARD' });
    expect(state.reviewed).toBe(true);

    state = apply(state, { type: 'RATE', rating: 'good' });
    expect(state.phase).toBe('rated');
    expect(state.rating).toBe('good');

    state = apply(state, { type: 'NEXT', nextRiffId: 'seg_4800' });
    expect(state.phase).toBe('next');
    expect(state.nextRiffId).toBe('seg_4800');
    expect(state.riffId).toBe('seg_1200');

    state = apply(state, { type: 'SELECT_RIFF', riffId: 'seg_4800' });
    expect(state.phase).toBe('listening');
    expect(state.riffId).toBe('seg_4800');
    expect(state.nextRiffId).toBeNull();
    expect(state.take).toBeNull();
    expect(state.reviewed).toBe(false);
    expect(state.rating).toBeNull();
  });

  it('keeps the record arm through a manual replay', () => {
    const armed = armedForTake1();
    const replayed = apply(armed, { type: 'LOOP_DONE' });

    expect(replayed).toBe(armed);
    expect(replayed.phase).toBe('recording');
    expect(replayed.recordingStarted).toBe(false);
  });

  it('cancels mid-drill back to idle', () => {
    const cancelled = apply(inLoop(), { type: 'CANCEL' });

    expect(cancelled).toEqual(createDrillState());
    expect(cancelled.phase).toBe('idle');
  });

  it('resets on a video change, including an unrated take', () => {
    const changed = apply(reviewingTake1(), { type: 'VIDEO_CHANGED' });

    expect(changed).toEqual(createDrillState());
    expect(changed.take).toBeNull();
    expect(changed.riffId).toBeNull();
  });

  it('records an optional take 2 after the A/B/A review', () => {
    let state = heardTake1();

    state = apply(state, { type: 'TAKE_2' });
    expect(state.phase).toBe('take2');
    expect(state.take).toBe(2);
    expect(state.reviewed).toBe(false);

    const beforeReview = state;
    state = apply(state, { type: 'RATE', rating: 'again' });
    expect(state).toBe(beforeReview);

    state = apply(state, { type: 'RECORD_START' });
    expect(state.phase).toBe('recording');
    expect(state.take).toBe(2);
    expect(state.recordingStarted).toBe(true);

    state = apply(state, { type: 'TAKE_READY' });
    expect(state.phase).toBe('reviewing');
    expect(state.take).toBe(2);
    expect(state.reviewed).toBe(false);

    state = apply(state, { type: 'TAKE_HEARD' });
    expect(state.reviewed).toBe(true);

    state = apply(state, { type: 'RATE', rating: 'again' });
    expect(state.phase).toBe('rated');
    expect(state.rating).toBe('again');
  });

  it('enters a recoverable error when the mic is denied', () => {
    let state = recordingTake1();
    state = apply(state, { type: 'MIC_DENIED' });

    expect(state.phase).toBe('error');
    expect(state.error).toBe('mic-denied');
    expect(state.resumePhase).toBe('recording');
    expect(state.riffId).toBe('seg_0');
    expect(state.take).toBe(1);

    state = apply(state, { type: 'MIC_GRANTED' });
    expect(state.phase).toBe('recording');
    expect(state.error).toBeNull();
    expect(state.resumePhase).toBeNull();
    expect(state.recordingStarted).toBe(false);
    expect(state.take).toBe(1);
  });

  it('ignores a mic denial outside the phases that can request the mic', () => {
    const listening = selected();
    expect(apply(listening, { type: 'MIC_DENIED' })).toBe(listening);

    const loop = inLoop();
    expect(apply(loop, { type: 'MIC_DENIED' })).toBe(loop);

    const rated = apply(heardTake1(), { type: 'RATE', rating: 'good' });
    expect(apply(rated, { type: 'MIC_DENIED' })).toBe(rated);

    const next = apply(rated, { type: 'NEXT' });
    expect(apply(next, { type: 'MIC_DENIED' })).toBe(next);
  });

  it('recovers a mic denial while reviewing or arming take 2', () => {
    const reviewing = apply(reviewingTake1(), { type: 'MIC_DENIED' });
    expect(reviewing.phase).toBe('error');
    expect(reviewing.resumePhase).toBe('reviewing');
    expect(apply(reviewing, { type: 'MIC_GRANTED' }).phase).toBe('reviewing');

    const take2 = apply(
      heardTake1(),
      { type: 'TAKE_2' },
      { type: 'MIC_DENIED' },
    );
    expect(take2.phase).toBe('error');
    expect(take2.resumePhase).toBe('take2');
    expect(apply(take2, { type: 'MIC_GRANTED' }).phase).toBe('take2');
  });

  it('can leave the mic error by cancelling', () => {
    let state = apply(recordingTake1(), { type: 'MIC_DENIED' });
    state = apply(state, { type: 'CANCEL' });

    expect(state).toEqual(createDrillState());
  });

  it('ignores invalid transitions without touching state', () => {
    const idle = createDrillState();
    expect(apply(idle, { type: 'LISTENING_DONE' })).toBe(idle);
    expect(apply(idle, { type: 'RECORD_START' })).toBe(idle);
    expect(apply(idle, { type: 'MIC_DENIED' })).toBe(idle);

    const listening = selected();
    expect(apply(listening, { type: 'LOOP_DONE' })).toBe(listening);
    expect(apply(listening, { type: 'NEXT' })).toBe(listening);
    expect(apply(listening, { type: 'MIC_GRANTED' })).toBe(listening);

    const loop = inLoop();
    expect(apply(loop, { type: 'RECORD_START' })).toBe(loop);
    expect(apply(loop, { type: 'TAKE_READY' })).toBe(loop);

    const armed = armedForTake1();
    expect(apply(armed, { type: 'TAKE_READY' })).toBe(armed);
    expect(apply(armed, { type: 'SELECT_RIFF', riffId: 'seg_9' })).toBe(armed);

    const reviewing = reviewingTake1();
    expect(apply(reviewing, { type: 'TAKE_2' })).toBe(reviewing);
    expect(apply(reviewing, { type: 'RATE', rating: 'good' })).toBe(reviewing);
    expect(apply(reviewing, { type: 'NEXT' })).toBe(reviewing);

    const reviewed = heardTake1();
    expect(apply(reviewed, { type: 'TAKE_HEARD' })).toBe(reviewed);

    const rated = apply(reviewed, { type: 'RATE', rating: 'good' });
    expect(apply(rated, { type: 'RATE', rating: 'again' })).toBe(rated);
    expect(apply(rated, { type: 'RECORD_START' })).toBe(rated);
  });

  it('does not allow a second take after take 2 was used', () => {
    let state = heardTake1();
    state = apply(
      state,
      { type: 'TAKE_2' },
      { type: 'RECORD_START' },
      { type: 'TAKE_READY' },
      { type: 'TAKE_HEARD' },
    );

    expect(state.phase).toBe('reviewing');
    expect(state.take).toBe(2);
    expect(apply(state, { type: 'TAKE_2' })).toBe(state);
  });

  it('unlocks the rating only after the active take is heard', () => {
    const reviewing = reviewingTake1();
    expect(apply(reviewing, { type: 'RATE', rating: 'good' })).toBe(reviewing);

    const heard = apply(reviewing, { type: 'TAKE_HEARD' });
    expect(heard.reviewed).toBe(true);
    expect(apply(heard, { type: 'RATE', rating: 'good' }).phase).toBe('rated');
  });

  it('resets the heard flag when the active take changes', () => {
    const switched = apply(heardTake1(), { type: 'TAKE_SELECTED' });

    expect(switched.reviewed).toBe(false);
    expect(apply(switched, { type: 'RATE', rating: 'good' })).toBe(switched);

    const reheard = apply(switched, { type: 'TAKE_HEARD' });
    expect(apply(reheard, { type: 'RATE', rating: 'again' }).phase).toBe('rated');
  });

  it('clears a stale heard flag when a take becomes ready', () => {
    const stale: DrillState = {
      ...reviewingTake1(),
      phase: 'recording',
      recordingStarted: true,
      reviewed: true,
    };

    const ready = apply(stale, { type: 'TAKE_READY' });
    expect(ready.phase).toBe('reviewing');
    expect(ready.reviewed).toBe(false);
  });

  it('ignores take-heard and take-selected outside the review phase', () => {
    const listening = selected();
    expect(apply(listening, { type: 'TAKE_HEARD' })).toBe(listening);
    expect(apply(listening, { type: 'TAKE_SELECTED' })).toBe(listening);

    const rated = apply(heardTake1(), { type: 'RATE', rating: 'good' });
    expect(apply(rated, { type: 'TAKE_HEARD' })).toBe(rated);
    expect(apply(rated, { type: 'TAKE_SELECTED' })).toBe(rated);
  });
});
