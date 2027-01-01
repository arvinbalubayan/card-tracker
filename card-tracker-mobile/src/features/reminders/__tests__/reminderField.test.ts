import { fromOptionId, reminderFieldHelper, toOptionId } from '../components/ReminderField';
import { OVERRIDE } from '../copy';

describe('reminder field rules (5.7.1)', () => {
  const base = { cancelled: false, hasDate: true, effectiveDays: 3, blocked: false };

  it('shows the first helper that applies', () => {
    expect(reminderFieldHelper({ ...base, cancelled: true, hasDate: false, blocked: true })).toEqual({
      text: OVERRIDE.formCancelled,
      warning: false,
    });
    expect(reminderFieldHelper({ ...base, hasDate: false, blocked: true })).toEqual({ text: OVERRIDE.formNoDate, warning: false });
    expect(reminderFieldHelper({ ...base, effectiveDays: 0, blocked: true })).toBeNull();
    expect(reminderFieldHelper({ ...base, blocked: true })).toEqual({ text: OVERRIDE.formBlocked, warning: true });
    expect(reminderFieldHelper(base)).toBeNull();
  });

  it('maps option ids both ways, and an unknown id to the default', () => {
    expect(toOptionId(null)).toBe('default');
    expect(toOptionId(7)).toBe('7');
    expect(fromOptionId('default')).toBeNull();
    expect(fromOptionId('7')).toBe(7);
    expect(fromOptionId('5')).toBeNull();
  });
});
