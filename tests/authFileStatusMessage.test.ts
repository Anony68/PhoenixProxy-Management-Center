import { describe, expect, it } from 'bun:test';
import { describeAuthFileStatusMessage } from '../src/features/authFiles/constants';

describe('describeAuthFileStatusMessage', () => {
  it('flags Kimi quota exhaustion and unwraps the JSON message', () => {
    const raw =
      '{"error":{"message":"You\'ve reached your 5-hour usage limit.","type":"exceeded_current_quota_error"}}';
    expect(describeAuthFileStatusMessage(raw)).toEqual({
      text: "You've reached your 5-hour usage limit.",
      quota: true,
    });
  });

  it('keeps plain text and non-quota errors readable', () => {
    expect(describeAuthFileStatusMessage('token expired')).toEqual({
      text: 'token expired',
      quota: false,
    });
    expect(describeAuthFileStatusMessage('{"error":{"message":"bad gateway"}}').text).toBe(
      'bad gateway'
    );
  });
});
