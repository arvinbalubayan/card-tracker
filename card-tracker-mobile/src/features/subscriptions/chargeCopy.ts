import { CYCLE_LABELS, type SubscriptionCycle } from '../../utils/money';

/** Charge form copy (Insights 5.3). */
export const CHARGE_FORM = {
  addTitle: 'Add charge',
  editTitle: 'Edit charge',
  saveAdd: 'Save charge',
  saveEdit: 'Save changes',
  delete: 'Delete charge',
  saveError: "We couldn't save this charge. Please try again.",
  checkFields: 'Check the highlighted fields.',
  merchantLabel: 'Merchant',
  merchantPlaceholder: 'e.g. SM Supermarket',
  amountLabel: 'Amount',
  currencyLabel: 'Currency',
  dateLabel: 'Date',
  cardLabel: 'Card (optional)',
  noCardHelper: 'Without a card it goes to Unassigned.',
  staysPart: (service: string) => `It stays part of ${service}.`,
  bannerUnconfirmed:
    "This charge isn't confirmed yet. Saving your changes won't confirm it. To count it, use Confirm charge.",
  bannerNewest: (service: string) =>
    `This is the latest ${service} charge. Changing its amount, currency or date also updates the ${service} subscription.`,
  bannerOlder: (service: string) => `This is an older ${service} charge. Changes here don't change the subscription.`,
  moveOneTime: (merchant: string) => `${merchant} receipts without card digits will go to this card too.`,
  moveJoins: (service: string, card: string) =>
    `This charge moves to your ${service} subscription on ${card}. ${service} receipts without card digits will go there too.`,
  moveLeaves: (service: string, card: string) =>
    `This charge will leave your ${service} subscription, which stays on ${card}. ${service} receipts without card digits will go to the new card.`,
  duplicateTitle: 'This charge may already be here',
  duplicateBody: (merchant: string, amount: string, date: string, card: string) =>
    `You have ${merchant}, ${amount} on ${date} on ${card}. Add another one anyway?`,
  duplicateUnconfirmed: "That one is from a bank text and isn't confirmed yet. You can confirm it instead from Payment history.",
  goBack: 'Go back',
  addAnyway: 'Add anyway',
  discardTitle: 'Discard changes?',
  discardAdd: "This charge won't be saved.",
  discardEdit: "Your changes to this charge won't be saved.",
} as const;

export const CHARGE_SAVED = {
  toCard: (card: string) => `Charge saved to ${card}.`,
  unassigned: 'Saved to Unassigned. You can pick a card anytime.',
  joined: (service: string) => `Charge saved. It's part of your ${service} subscription now.`,
  created: (service: string, cycle: SubscriptionCycle) =>
    `Charge saved. ${service} looks ${CYCLE_LABELS[cycle].toLowerCase()}, so it's now in your subscriptions.`,
  edited: 'Changes saved.',
  editedSubscription: (service: string) => `Changes saved. ${service} updated to match.`,
  editedUnconfirmed: "Changes saved. This charge still isn't confirmed.",
  moved: (card: string) => `Moved to ${card}. Changes saved.`,
  deleted: 'Charge deleted.',
} as const;
