/**
 * Made-up receipt and alert texts for the rule tests. They follow the publicly known shape of
 * each sender's messages, but every name, number, date and reference here is invented. None
 * is a real customer's message.
 */
export interface Fixture {
  name: string;
  text: string;
  subject?: string;
  expected: Record<string, unknown>;
}

export const FIXTURES: Record<string, Fixture[]> = {
  netflix: [
    {
      name: 'monthly receipt with a masked Visa',
      subject: 'Your Netflix receipt',
      text: [
        'Hi Sample User,',
        'Thanks for your Netflix membership payment.',
        'Plan: Standard (monthly)',
        'Billing date: December 20, 2026',
        'Amount: ₱549.00',
        'Payment method: Visa •••• 1234',
        'Next billing date: January 20, 2027',
      ].join('\n'),
      expected: {
        merchant: 'Netflix',
        serviceKey: 'netflix',
        amountMinor: 54900,
        currency: 'PHP',
        chargedAt: '2026-12-20',
        nextChargeDate: '2027-01-20',
        cardLast4: '1234',
        cardBrand: 'visa',
        isSubscription: true,
        cycle: 'monthly',
        manageUrl: 'https://www.netflix.com/youraccount',
      },
    },
    {
      name: 'receipt in USD with no next date',
      text: 'Netflix receipt. Your membership: Premium. Total charged: USD 22.99 on 05 Dec 2026 to Mastercard ending in 5678.',
      expected: {
        merchant: 'Netflix',
        amountMinor: 2299,
        currency: 'USD',
        chargedAt: '2026-12-05',
        nextChargeDate: '2027-01-05',
        cardLast4: '5678',
        cardBrand: 'mastercard',
        isSubscription: true,
      },
    },
  ],
  spotify: [
    {
      name: 'Premium Individual receipt',
      subject: 'Your Spotify Premium receipt',
      text: [
        'Spotify Premium Individual',
        'Date: 18/12/2026',
        'Total PHP 279.00',
        'Paid with Mastercard ending in 4321',
        'Your next payment is on 18/01/2027.',
      ].join('\n'),
      expected: {
        merchant: 'Spotify',
        amountMinor: 27900,
        currency: 'PHP',
        chargedAt: '2026-12-18',
        cardLast4: '4321',
        isSubscription: true,
        cycle: 'monthly',
        manageUrl: 'https://www.spotify.com/account/subscription/',
      },
    },
    {
      name: 'yearly plan paid in SGD',
      text: 'Thanks for your Spotify payment. Premium Duo, billed yearly. Total S$ 155.88. Date: Dec 1, 2026. Card: Visa-9876',
      expected: {
        merchant: 'Spotify',
        amountMinor: 15588,
        currency: 'SGD',
        chargedAt: '2026-12-01',
        cycle: 'yearly',
        nextChargeDate: '2027-12-01',
        cardLast4: '9876',
        cardBrand: 'visa',
      },
    },
  ],
  'youtube-premium': [
    {
      name: 'Google Payments receipt',
      text: [
        'Google Payments receipt',
        'YouTube Premium (Individual) - monthly membership',
        'Order date: Dec 3, 2026',
        'Total: ₱239.00/mo',
        'Payment method: Mastercard-2468',
        'Your membership will renew on Jan 3, 2027.',
      ].join('\n'),
      expected: {
        merchant: 'YouTube Premium',
        amountMinor: 23900,
        currency: 'PHP',
        chargedAt: '2026-12-03',
        nextChargeDate: '2027-01-03',
        cardLast4: '2468',
        cardBrand: 'mastercard',
        isSubscription: true,
        manageUrl: 'https://www.youtube.com/paid_memberships',
      },
    },
    {
      name: 'family plan with the amount after the code',
      text: 'Your YouTube Premium Family membership receipt. Charged 449.00 PHP on 2026-11-28 to Visa ending 1357.',
      expected: {
        merchant: 'YouTube Premium',
        amountMinor: 44900,
        currency: 'PHP',
        chargedAt: '2026-11-28',
        cardLast4: '1357',
      },
    },
  ],
  'google-play': [
    {
      name: 'a subscription bought on Play',
      subject: 'Your Google Play Order Receipt',
      text: [
        'Google Play',
        'Thank you. You have started a subscription.',
        'Item: Sample Language App Super (Monthly)',
        'Auto-renewing subscription',
        'Total: PHP 299.00/month',
        'Order date: Dec 10, 2026',
        'Payment method: Visa-1111',
      ].join('\n'),
      expected: {
        merchant: 'Sample Language App Super',
        serviceKey: 'google-play:sample-language-app-super',
        amountMinor: 29900,
        currency: 'PHP',
        chargedAt: '2026-12-10',
        isSubscription: true,
        cycle: 'monthly',
        cardLast4: '1111',
        manageUrl: 'https://play.google.com/store/account/subscriptions',
      },
    },
    {
      name: 'a one-off purchase',
      text: 'Google Play order receipt. Item: Puzzle Game Coins Pack. Total: ₱99.00. Order date: 12/12/2026. Payment method: Mastercard-2222',
      expected: {
        merchant: 'Puzzle Game Coins Pack',
        amountMinor: 9900,
        currency: 'PHP',
        chargedAt: '2026-12-12',
        isSubscription: false,
        cycle: undefined,
        nextChargeDate: undefined,
      },
    },
  ],
  apple: [
    {
      name: 'iCloud+ renewal',
      subject: 'Your receipt from Apple',
      text: [
        'Receipt from Apple',
        'Apple Account: sample@example.com',
        'Date: 15 Dec 2026',
        'Subscription: iCloud+ with 50 GB (Monthly)',
        'Renews 15 Jan 2027',
        'Total ₱49.00',
        'Billed to Visa •••• 3333',
      ].join('\n'),
      expected: {
        merchant: 'iCloud+ with 50 GB',
        amountMinor: 4900,
        currency: 'PHP',
        chargedAt: '2026-12-15',
        nextChargeDate: '2027-01-15',
        isSubscription: true,
        cardLast4: '3333',
        manageUrl: 'https://apps.apple.com/account/subscriptions',
      },
    },
    {
      name: 'an App Store one-off purchase',
      text: 'Receipt from Apple. App Store. Item: Sample Photo Filters Pro. Date: Dec 2, 2026. Total $4.99. Billed to Mastercard •••• 4444',
      expected: {
        merchant: 'Sample Photo Filters Pro',
        amountMinor: 499,
        currency: 'USD',
        isSubscription: false,
        cardLast4: '4444',
      },
    },
  ],
  'disney-plus': [
    {
      name: 'monthly Disney+',
      text: 'Disney+ billing receipt. Thanks for subscribing. Monthly plan. Amount charged: USD 7.99. Billing date: 2026-12-08. Next billing date: 2027-01-08. Visa ending in 5555.',
      expected: {
        merchant: 'Disney+',
        amountMinor: 799,
        currency: 'USD',
        chargedAt: '2026-12-08',
        nextChargeDate: '2027-01-08',
        cardLast4: '5555',
        manageUrl: 'https://www.disneyplus.com/account',
      },
    },
    {
      name: 'yearly Disney Plus in SGD',
      text: 'Your Disney Plus annual subscription has renewed. Total S$ 139.98 charged on Dec 9, 2026 to Mastercard •••• 6666.',
      expected: { merchant: 'Disney+', amountMinor: 13998, currency: 'SGD', cycle: 'yearly', nextChargeDate: '2027-12-09' },
    },
  ],
  'amazon-prime': [
    {
      name: 'Prime membership with a dollar sign',
      text: 'Thank you for being an Amazon Prime member. We charged $14.99 for your Prime membership on December 7, 2026. Payment: Visa ending in 7777. Your membership renews on January 7, 2027.',
      expected: {
        merchant: 'Amazon Prime',
        amountMinor: 1499,
        currency: 'USD',
        chargedAt: '2026-12-07',
        nextChargeDate: '2027-01-07',
        cardLast4: '7777',
        manageUrl: 'https://www.amazon.com/gp/primecentral',
      },
    },
    {
      name: 'annual Prime in JPY',
      text: 'Amazon Prime membership renewal receipt. Annual plan. Total ¥5,900. Date: 2026-12-01. Card ending 8888.',
      expected: { merchant: 'Amazon Prime', amountMinor: 5900, currency: 'JPY', cycle: 'yearly' },
    },
  ],
  chatgpt: [
    {
      name: 'ChatGPT Plus receipt',
      subject: 'Your receipt from OpenAI',
      text: [
        'Receipt from OpenAI, LLC',
        'Date paid: December 14, 2026',
        'ChatGPT Plus Subscription   1   $20.00',
        'Amount paid $20.00',
        'Payment method: Visa - 9999',
      ].join('\n'),
      expected: {
        merchant: 'ChatGPT',
        amountMinor: 2000,
        currency: 'USD',
        chargedAt: '2026-12-14',
        nextChargeDate: '2027-01-14',
        cardLast4: '9999',
        isSubscription: true,
        manageUrl: 'https://chatgpt.com/#settings/Subscription',
      },
    },
    {
      name: 'ChatGPT invoice in PHP',
      text: 'OpenAI invoice for ChatGPT Plus. Billed monthly. Total: PHP 1,120.00. Invoice date: 2026-12-16. Mastercard ending in 1212.',
      expected: { merchant: 'ChatGPT', amountMinor: 112000, currency: 'PHP', chargedAt: '2026-12-16', cardLast4: '1212' },
    },
  ],
  'microsoft-365': [
    {
      name: 'Microsoft 365 Personal, yearly',
      text: 'Thanks for your Microsoft 365 Personal subscription order. Annual plan. Total: PHP 3,499.00. Order date: 11/30/2026. Renewal date: 11/30/2027. Visa **** 1313',
      expected: {
        merchant: 'Microsoft 365',
        amountMinor: 349900,
        currency: 'PHP',
        chargedAt: '2026-11-30',
        nextChargeDate: '2027-11-30',
        cycle: 'yearly',
        cardLast4: '1313',
        manageUrl: 'https://account.microsoft.com/services',
      },
    },
    {
      name: 'Office 365 monthly in EUR',
      text: 'Office 365 Family billing receipt. Monthly. Amount: €10.00. Date: 3 Dec 2026. Mastercard ending in 1414.',
      expected: { merchant: 'Microsoft 365', amountMinor: 1000, currency: 'EUR', cycle: 'monthly', chargedAt: '2026-12-03' },
    },
  ],
  bdo: [
    {
      name: 'credit card SMS for Netflix',
      text: 'BDO: Your BDO Credit Card ending 1234 was used for PHP 549.00 at NETFLIX.COM on 12/20/2026 10:15 AM. Not you? Call the number on the back of your card.',
      expected: {
        merchant: 'Netflix',
        serviceKey: 'netflix',
        amountMinor: 54900,
        currency: 'PHP',
        chargedAt: '2026-12-20',
        cardLast4: '1234',
        isSubscription: true,
        nextChargeDate: '2027-01-20',
      },
    },
    {
      name: 'transaction alert with first and last 4',
      text: 'BDO Transaction Alert: A purchase of USD 9.99 was made using your BDO Mastercard 5412-XXXX-XXXX-5678 at SAMPLE BOOKSTORE on Dec 20, 2026.',
      expected: {
        merchant: 'SAMPLE BOOKSTORE',
        serviceKey: 'm:sample-bookstore',
        amountMinor: 999,
        currency: 'USD',
        cardFirst4: '5412',
        cardLast4: '5678',
        cardBrand: 'mastercard',
        isSubscription: false,
      },
    },
  ],
  bpi: [
    {
      name: 'purchase SMS',
      text: "BPI: You've made a purchase of PHP 1,299.00 at SM SUPERMARKET using your BPI card ending in 4321 on 20 Dec 2026.",
      expected: {
        merchant: 'SM SUPERMARKET',
        amountMinor: 129900,
        currency: 'PHP',
        chargedAt: '2026-12-20',
        cardLast4: '4321',
        isSubscription: false,
      },
    },
    {
      name: 'bare peso sign and a short year',
      text: 'BPI Credit Card Alert: P279.00 was charged to card ending 4321 at SPOTIFY P0ABC123 on 12/18/26.',
      expected: { merchant: 'Spotify', amountMinor: 27900, currency: 'PHP', chargedAt: '2026-12-18', isSubscription: true },
    },
  ],
  metrobank: [
    {
      name: 'card charged SMS',
      text: 'Metrobank: Your card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20.',
      expected: { merchant: 'SAMPLE COFFEE CO', amountMinor: 27900, currency: 'PHP', chargedAt: '2026-12-20', cardLast4: '2468' },
    },
    {
      name: 'purchase with a merchant label',
      text: 'Metrobank Credit Card ***2468 purchase: USD 20.00. Merchant: OPENAI *CHATGPT SUBSCR 12/18/2026',
      expected: { merchant: 'ChatGPT', serviceKey: 'chatgpt', amountMinor: 2000, currency: 'USD', chargedAt: '2026-12-18', cardLast4: '2468' },
    },
  ],
  'security-bank': [
    {
      name: 'purchase SMS',
      text: 'Security Bank: Purchase of PHP 549.00 at NETFLIX.COM on your card ending 1357 on Dec 20, 2026.',
      expected: { merchant: 'Netflix', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20', cardLast4: '1357' },
    },
    {
      name: 'thousands separator and a masked card',
      text: 'SecurityBank Alert: Transaction of PHP 12,345.67 at SAMPLE APPLIANCE CENTER was made on card **** 1357 on 12/05/2026.',
      expected: { merchant: 'SAMPLE APPLIANCE CENTER', amountMinor: 1234567, chargedAt: '2026-12-05', cardLast4: '1357' },
    },
  ],
  unionbank: [
    {
      name: 'paid to a merchant',
      text: 'UnionBank: Your card ending in 9753 was used to pay PHP 2,315.50 to LAZADA SAMPLE on 12/20/2026.',
      expected: { merchant: 'LAZADA SAMPLE', amountMinor: 231550, currency: 'PHP', chargedAt: '2026-12-20', cardLast4: '9753' },
    },
    {
      name: 'charged at a subscription service',
      text: 'UnionBank Alert: Your Visa card ending 9753 has been charged USD 10.99 at DISNEYPLUS on Dec 21, 2026.',
      expected: { merchant: 'Disney+', amountMinor: 1099, currency: 'USD', isSubscription: true, cardBrand: 'visa' },
    },
  ],
};

/**
 * Bank SMS (AC5): made-up bank messages that name an amount or a merchant but are not charges.
 * Each bank has a one-time PIN, a balance or statement alert, a promo, a payment received and a
 * declined transaction. None may be read as a charge. Every name, number and code is invented.
 */
export const NON_CHARGE_FIXTURES: Record<string, Record<string, string>> = {
  bdo: {
    otp: 'BDO: Your One-Time PIN is 482913 for your purchase of PHP 549.00 at NETFLIX.COM using card ending 1234. Never share your OTP.',
    balance:
      'BDO: Your BDO Credit Card ending 1234 statement balance is PHP 12,345.67. Minimum amount due: PHP 850.00. Payment due date: 01/05/2027.',
    promo:
      'BDO: Get up to 10% cashback when you use your BDO card at SAMPLE MALL! Min. purchase of PHP 5,000. Per DTI Fair Trade Permit No. 0000.',
    paymentReceived: 'BDO: We have received your payment of PHP 5,000.00 for your credit card ending 1234 on 12/20/2026. Thank you!',
    declined: 'BDO: A purchase of PHP 3,000.00 at SAMPLE GADGETS using your card ending 1234 was declined on 12/20/2026.',
  },
  bpi: {
    otp: 'BPI: 735102 is your one-time PIN (OTP) for the transaction of PHP 1,299.00 at SAMPLE STORE. Do not share it with anyone.',
    balance: 'BPI: As of 12/20/2026, your available balance is PHP 45,210.00 and your outstanding balance is PHP 4,790.00.',
    promo: "BPI: Limited time only! Enjoy 0% installment on purchases of PHP 10,000 at SAMPLE APPLIANCES. Apply now. Per DTI Permit No. 0000.",
    paymentReceived: 'BPI: Thank you for your payment of PHP 2,500.00 to your BPI card ending 4321. It was posted on 12/20/2026.',
    declined: 'BPI: Your transaction of PHP 899.00 at SAMPLE ONLINE SHOP using card ending 4321 was not approved.',
  },
  metrobank: {
    otp: 'Metrobank: Your OTP is 219384. Use it to confirm your purchase of USD 20.00 at SAMPLE SOFTWARE with card ending 2468.',
    balance: 'Metrobank: Your card ending 2468 current balance is PHP 8,410.25 as of 12/20/2026. Total amount due: PHP 8,410.25.',
    promo: 'Metrobank: Exclusive offer! Earn double rewards points on every purchase of PHP 1,000 at SAMPLE CAFE until 12/31/2026.',
    paymentReceived: 'Metrobank: Payment of PHP 8,410.25 has been received for your card ending 2468. Thank you.',
    declined: 'Metrobank: Your card ending 2468 was charged PHP 1,500.00 at SAMPLE AIRLINE but the transaction failed.',
  },
  'security-bank': {
    otp: 'Security Bank: 660417 is your verification code for the purchase of PHP 549.00 at NETFLIX.COM. Never share this code.',
    balance: 'Security Bank: Your statement of account for card ending 1357 is ready. Total amount due PHP 3,210.00.',
    promo: 'Security Bank: Special offer! Get 5% cash back on purchases of PHP 2,000 at SAMPLE GROCER with your card. Sign up now.',
    paymentReceived: 'Security Bank: Your payment of PHP 3,210.00 was posted to your card ending 1357 on 12/20/2026. Thank you!',
    declined: 'Security Bank: Purchase of PHP 7,800.00 at SAMPLE TRAVEL on your card ending 1357 was unsuccessful.',
  },
  unionbank: {
    otp: 'UnionBank: Your one-time password is 905532. It is valid for 5 minutes for your payment of PHP 2,315.50 to LAZADA SAMPLE.',
    balance: 'UnionBank: Your account ending 9753 balance is PHP 15,000.00 as of 12/20/2026.',
    promo: 'UnionBank: Promo alert! Use your UnionBank card and get 20% off purchases of PHP 1,500 at SAMPLE RESTO. T&Cs apply.',
    paymentReceived: 'UnionBank: You have received PHP 1,000.00 from SAMPLE SENDER. It has been credited to your account ending 9753.',
    declined: 'UnionBank: Your card ending 9753 was used to pay PHP 2,315.50 to LAZADA SAMPLE but it was reversed on 12/21/2026.',
  },
};

/**
 * Bank SMS (AC6): made-up charge alerts as they arrive by notification. Some don't name the bank
 * (a bank-app push, or a text whose sender is the bank): the listener's bank name is added as
 * the subject.
 */
export const SMS_CHARGE_FIXTURES: { bankId: string; text: string; expected: Record<string, unknown> }[] = [
  {
    bankId: 'bdo',
    text: 'Your BDO Credit Card ending 1234 was used for PHP 549.00 at NETFLIX.COM on 12/20/2026 10:15 AM.',
    expected: { merchant: 'Netflix', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20', cardLast4: '1234' },
  },
  {
    bankId: 'bpi',
    text: 'Transaction alert\nYou have made a purchase of PHP 1,299.00 at SAMPLE SUPERMARKET using your card ending in 4321 on 20 Dec 2026.',
    expected: { merchant: 'SAMPLE SUPERMARKET', amountMinor: 129900, chargedAt: '2026-12-20', cardLast4: '4321' },
  },
  {
    bankId: 'metrobank',
    text: 'Card alert\nYour card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20.',
    expected: { merchant: 'SAMPLE COFFEE CO', amountMinor: 27900, chargedAt: '2026-12-20', cardLast4: '2468' },
  },
  {
    bankId: 'security-bank',
    text: 'Purchase of PHP 549.00 at NETFLIX.COM on your card ending 1357 on Dec 20, 2026.',
    expected: { merchant: 'Netflix', amountMinor: 54900, chargedAt: '2026-12-20', cardLast4: '1357' },
  },
  {
    bankId: 'unionbank',
    text: 'Your card ending in 9753 was used to pay PHP 2,315.50 to LAZADA SAMPLE on 12/20/2026.',
    expected: { merchant: 'LAZADA SAMPLE', amountMinor: 231550, chargedAt: '2026-12-20', cardLast4: '9753' },
  },
];

/**
 * Review fix B1: real charge alerts often end with an anti-scam note ("Never share your OTP")
 * and, for debit cards, the balance left. These are charges and must still be read, by the
 * Bank SMS path and by share or paste. Made-up texts.
 */
export const FOOTER_CHARGE_FIXTURES: { bankId: string; text: string; expected: Record<string, unknown> }[] = [
  {
    bankId: 'bdo',
    text: 'BDO: Your BDO Credit Card ending 1234 was used for PHP 549.00 at NETFLIX.COM on 12/20/2026. BDO will never ask for your OTP or PIN. Never share it with anyone.',
    expected: { merchant: 'Netflix', amountMinor: 54900, currency: 'PHP', chargedAt: '2026-12-20', cardLast4: '1234' },
  },
  {
    bankId: 'bpi',
    text: "BPI: You've made a purchase of PHP 1,299.00 at SAMPLE SUPERMARKET using your card ending in 4321 on 20 Dec 2026. Available balance is PHP 45,210.00. Do not share your OTP with anyone.",
    expected: { merchant: 'SAMPLE SUPERMARKET', amountMinor: 129900, chargedAt: '2026-12-20', cardLast4: '4321' },
  },
  {
    bankId: 'metrobank',
    text: 'Metrobank: Your card ending 2468 was charged PHP 279.00 at SAMPLE COFFEE CO on 2026-12-20. Your available balance is PHP 5,120.50.\nNot you? Call us. Metrobank will never ask for your one-time PIN.',
    expected: { merchant: 'SAMPLE COFFEE CO', amountMinor: 27900, chargedAt: '2026-12-20', cardLast4: '2468' },
  },
  {
    bankId: 'security-bank',
    text: 'Security Bank: Purchase of PHP 549.00 at NETFLIX.COM on your card ending 1357 on Dec 20, 2026. Remaining balance: PHP 9,451.00. Beware of scams: never give your OTP to anyone.',
    expected: { merchant: 'Netflix', amountMinor: 54900, chargedAt: '2026-12-20', cardLast4: '1357' },
  },
  {
    bankId: 'unionbank',
    text: 'UnionBank: Your card ending in 9753 was used to pay PHP 2,315.50 to LAZADA SAMPLE on 12/20/2026. Account balance is PHP 12,684.50. UnionBank will never ask for your OTP. Report unauthorized transactions to our hotline.',
    expected: { merchant: 'LAZADA SAMPLE', amountMinor: 231550, chargedAt: '2026-12-20', cardLast4: '9753' },
  },
];

/**
 * Review R1: a safety note in the same sentence as the charge, or with no punctuation, and
 * merchant names that contain a safety word. The charge must still be read. The first four
 * are the reviewer's texts. Made-up texts.
 */
export const SAFETY_SENTENCE_FIXTURES: { name: string; bankId: string; text: string; expected: Record<string, unknown> }[] = [
  {
    name: 'reviewer 1: "not you?" after a comma',
    bankId: 'bdo',
    text: 'BDO: Your card ending 1234 was charged PHP 549.00 at NETFLIX.COM, not you? Call 8631-8000.',
    expected: { merchant: 'Netflix', amountMinor: 54900, currency: 'PHP', cardLast4: '1234' },
  },
  {
    name: 'reviewer 2: "if you did not make this" after a semicolon, no full stop',
    bankId: 'bdo',
    text: 'BDO: PHP 549.00 was charged to card 1234 at NETFLIX.COM on 12/20/26; if you did not make this, call us',
    expected: { merchant: 'Netflix', amountMinor: 54900, currency: 'PHP', cardLast4: '1234' },
  },
  {
    name: 'reviewer 3: a merchant that starts with "scam"',
    bankId: 'metrobank',
    text: 'Metrobank: Your card ending 2468 was charged PHP 450.00 at SCAMPI HOUSE on 2026-12-20.',
    expected: { merchant: 'SCAMPI HOUSE', amountMinor: 45000, currency: 'PHP', cardLast4: '2468', chargedAt: '2026-12-20' },
  },
  {
    name: 'reviewer 4: the note runs on with no punctuation',
    bankId: 'bpi',
    text: 'BPI: Your card ending 4321 was used for PHP 1,299.00 at SM STORE 12/20 Never share your OTP',
    expected: { merchant: 'SM STORE', amountMinor: 129900, currency: 'PHP', cardLast4: '4321' },
  },
  {
    name: 'a note with no punctuation at all, after the date',
    bankId: 'unionbank',
    text: 'UnionBank: Your card ending in 9753 was used to pay PHP 2,315.50 to LAZADA SAMPLE on 12/20/2026 UnionBank will never ask for your OTP',
    expected: { merchant: 'LAZADA SAMPLE', amountMinor: 231550, currency: 'PHP', cardLast4: '9753', chargedAt: '2026-12-20' },
  },
  {
    name: 'a note in the middle of the sentence, after the merchant',
    bankId: 'security-bank',
    text: 'Security Bank: Purchase of PHP 875.00 at SAMPLE GROCER on your card ending 1357 - beware of scams and never share your OTP - on Dec 20, 2026',
    expected: { merchant: 'SAMPLE GROCER', amountMinor: 87500, currency: 'PHP', cardLast4: '1357' },
  },
  {
    name: 'a merchant that starts with "fraud"',
    bankId: 'bpi',
    text: 'BPI: Your card ending 4321 was used for PHP 350.00 at FRAUDE BAKERY on 12/20/2026.',
    expected: { merchant: 'FRAUDE BAKERY', amountMinor: 35000, currency: 'PHP', cardLast4: '4321', chargedAt: '2026-12-20' },
  },
  {
    name: 'a safety note before the charge in the same sentence',
    bankId: 'metrobank',
    text: 'Metrobank fraud alert: your card ending 2468 was charged PHP 99.00 at SAMPLE KIOSK on 2026-12-20.',
    expected: { merchant: 'SAMPLE KIOSK', amountMinor: 9900, currency: 'PHP', cardLast4: '2468', chargedAt: '2026-12-20' },
  },
];
