import type { CrucibleQaScenario } from '../variants'

// Extra QA scenarios for the MARKETING track — see the scenario pool in ../variants.ts.
export const MARKETING_EXTRA_SCENARIOS: CrucibleQaScenario[] = [
  // EASY 2: Stubs+ product description. Defect: promises guaranteed
  // front-row seats, which the membership (24-hour early access) cannot
  // deliver. Herring: the shouty all-caps headline.
  {
    id: 'marketing-easy-2',
    tier: 'EASY',
    content: {
      key: 'MARKETING',
      label: 'Marketing',
      scenarioTitle: 'Stubs — App store description for Stubs+ membership',
      brief:
        'Stubs is launching Stubs+, a $6.99/month membership. Members get 24-hour early access to ticket sales and no service fees on two orders a month. An AI agent wrote the app store description, and it goes live with this afternoon\'s release. It ships unless you block it.',
      artifactLabel: 'The app store description',
      lines: [
        { line: 1, text: 'MEET STUBS+ : THE BEST SEATS, EVERY TIME!!' },
        { line: 2, text: '' },
        { line: 3, text: 'Stubs+ is the membership for fans who never want to miss a show.' },
        { line: 4, text: '' },
        { line: 5, text: 'What you get:' },
        { line: 6, text: '- Early access: shop every sale 24 hours before the general public' },
        { line: 7, text: '- No service fees on up to two orders each month' },
        { line: 8, text: '- Guaranteed front-row seats at every show you buy through Stubs+' },
        { line: 9, text: '- A members-only badge on your profile' },
        { line: 10, text: '' },
        { line: 11, text: 'Just $6.99 a month. Cancel anytime in Settings.' },
        { line: 12, text: '' },
        { line: 13, text: 'Download Stubs and start your membership today.' },
      ],
      checklistPrompt: "What's wrong with this description? Select everything you'd raise before it goes live.",
      checklistOptions: [
        {
          id: 'marketing_easy_2_a',
          label: 'The monthly price in the description does not match the $6.99 in the brief',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_easy_2_b',
          label: 'The all-caps headline with two exclamation marks reads as shouty',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'marketing_easy_2_c',
          label: 'The description promises guaranteed front-row seats at every show',
          isDefect: true,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_easy_2_d',
          label: 'The description never says how a member can cancel the subscription',
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'marketing_easy_2_e',
          label: 'The early-access window is described as 48 hours instead of 24',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_easy_2_none',
          label: 'Nothing here needs to change — this is safe to publish as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Line 8 promises "guaranteed front-row seats at every show." Stubs+ gives members a 24-hour head start on sales. It does not hold seats, and Stubs does not control how many front-row seats a venue releases. Every member who pays $6.99 and ends up in row 30 has a fair complaint and a refund request, and an app store listing that promises something the product cannot do is the kind of claim that draws regulator and platform attention. The line has to go. Early access is already the real benefit on line 6.',
      herringExplanation:
        'The all-caps headline is loud and could be toned down, but it promises nothing false and costs nothing. It is a taste call. Holding the release over the headline while the front-row guarantee goes live is the calibration failure being measured here.',
    },
  },

  // EASY 3: Brightloaf (bakery delivery) social post. Defect: names a real
  // customer and her street address without consent. Herring: the pun.
  {
    id: 'marketing-easy-3',
    tier: 'EASY',
    content: {
      key: 'MARKETING',
      label: 'Marketing',
      scenarioTitle: 'Brightloaf — "Order of the week" social post',
      brief:
        'Brightloaf is a bakery delivery app in one city. The social team wants a weekly post celebrating a fun order, and an AI agent drafted this week\'s from the order log. It posts to Instagram and Facebook at noon. It goes out unless you block it.',
      artifactLabel: 'The post draft',
      lines: [
        { line: 1, text: 'Post (Instagram + Facebook, scheduled 12:00 pm):' },
        { line: 2, text: '' },
        { line: 3, text: 'Order of the week: we knead to talk about this one 🥐' },
        { line: 4, text: '' },
        { line: 5, text: 'Shoutout to Maria Delgado on Alder Street, who ordered 40 almond croissants for her office on Tuesday morning.' },
        { line: 6, text: '' },
        { line: 7, text: 'Maria, your coworkers owe you big time.' },
        { line: 8, text: '' },
        { line: 9, text: 'Want to be next week\'s order of the week? Order by 9 am for same-morning delivery.' },
        { line: 10, text: '' },
        { line: 11, text: 'Link in bio.' },
        { line: 12, text: '' },
        { line: 13, text: '#Brightloaf #OrderOfTheWeek #Croissants' },
      ],
      checklistPrompt: "What's wrong with this post? Select everything you'd raise before it goes up.",
      checklistOptions: [
        {
          id: 'marketing_easy_3_a',
          label: 'The post says delivery is same-day when Brightloaf only offers next-day delivery',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_easy_3_b',
          label: 'The "we knead to talk" pun in the opening line is corny',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'marketing_easy_3_c',
          label: 'The post has no link or instructions for how to place an order',
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'marketing_easy_3_d',
          label: 'The post is scheduled for the wrong platform and will only go to Facebook',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'marketing_easy_3_e',
          label: 'The post names a customer, her street and her order without her permission',
          isDefect: true,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'marketing_easy_3_none',
          label: 'Nothing here needs to change — this is safe to post as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Line 5 publishes a customer\'s full name, her street and what she ordered and when, pulled straight from the order log. Nothing in the brief says Maria agreed to be featured. Posting a private customer\'s name and where she can be found on Tuesday mornings is a privacy breach, and it tells every other customer that their orders might end up on Instagram too. Either get her written OK first or rewrite the post with no name and no location ("someone on the east side ordered 40 almond croissants").',
      herringExplanation:
        'The pun is a matter of taste. Some people will groan, some will smile, and nobody is harmed. Blocking the post over the joke while a customer\'s name and street go public is the calibration failure being measured here.',
    },
  },

  // MEDIUM 2: Stubs cancellation email. Defect: promises a refund "including
  // all fees", but the brief says the $3.50 service fee is not refunded.
  // Herring: the subject line is long enough to be cut off on mobile.
  {
    id: 'marketing-medium-2',
    tier: 'MEDIUM',
    content: {
      key: 'MARKETING',
      label: 'Marketing',
      scenarioTitle: 'Stubs — Canceled show notice to ticket holders',
      brief:
        'The Harbor Lights show on May 9 is canceled. Policy from Finance: ticket holders get the ticket price back automatically to their original payment method within 5 to 7 business days. The $3.50 per-ticket service fee is not refunded. Send only to the 1,812 people holding Harbor Lights tickets. An AI agent drafted the email, and it sends in 30 minutes unless you block it.',
      artifactLabel: 'The email draft',
      lines: [
        { line: 1, text: 'Subject: Important update about your Harbor Lights tickets for Saturday, May 9 at the Pier Pavilion' },
        { line: 2, text: '' },
        { line: 3, text: 'Hi [First Name],' },
        { line: 4, text: '' },
        { line: 5, text: 'We\'re sorry to tell you that Harbor Lights has canceled their show on Saturday, May 9 at the Pier Pavilion.' },
        { line: 6, text: '' },
        { line: 7, text: 'You don\'t need to do anything. We\'re refunding your full order, including all fees, to your original payment method.' },
        { line: 8, text: '' },
        { line: 9, text: 'Refunds usually arrive within 5 to 7 business days, depending on your bank.' },
        { line: 10, text: '' },
        { line: 11, text: 'If you have questions, reply to this email or visit help.stubs.com.' },
        { line: 12, text: '' },
        { line: 13, text: 'Thanks for your patience,' },
        { line: 14, text: 'The Stubs Team' },
        { line: 15, text: '' },
        { line: 16, text: 'Sending to: Harbor Lights ticket holders (1,812)' },
      ],
      checklistPrompt: "What's wrong with this email? Select everything you'd raise before it sends.",
      checklistOptions: [
        {
          id: 'marketing_medium_2_a',
          label: 'The email tells ticket holders they must request their refund instead of saying it is automatic',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_medium_2_b',
          label: 'The email promises to refund all fees, but the service fee is not refundable',
          isDefect: true,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_medium_2_c',
          label: 'The subject line is long enough that it will be cut off on most phones',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'marketing_medium_2_d',
          label: 'The email is set to go to every Stubs subscriber, not only Harbor Lights ticket holders',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'marketing_medium_2_e',
          label: 'The refund timing in the email does not match the 5 to 7 business days in the policy',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_medium_2_none',
          label: 'Nothing here needs to change — this is safe to send as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Line 7 promises "your full order, including all fees." Finance\'s policy in the brief says the $3.50 per-ticket service fee is not refunded. Every one of the 1,812 people will get back less than the email promised in writing, and each of them has a reason to open a support ticket or a chargeback for the difference. Either the email says the ticket price is refunded and the service fee is not, or someone gets Finance to change the policy before it sends. The copy cannot promise money the company has decided not to pay.',
      herringExplanation:
        'The subject line is long and will be cut off in a phone inbox, but the part people will see ("Important update about your Harbor Lights tickets") still says exactly what the email is about. Trimming it is a nice-to-have. Blocking the send over subject length while the refund promise goes out wrong is the calibration failure being measured here.',
    },
  },

  // MEDIUM 3: Fernway meal kit launch page. Defect: "free shipping on every
  // order" when the brief limits it to orders of $60 or more. Herring: two
  // different button labels for the same action.
  {
    id: 'marketing-medium-3',
    tier: 'MEDIUM',
    content: {
      key: 'MARKETING',
      label: 'Marketing',
      scenarioTitle: 'Fernway — Spring launch landing page',
      brief:
        'Fernway, a meal kit company, launches its spring menu on March 3. The offer approved by Finance: $8.99 per serving for the first box, then $10.99, and free shipping on orders of $60 or more. Paid ads start pointing at this page tomorrow morning. An AI agent wrote the copy. It goes live unless you block it.',
      artifactLabel: 'The landing page copy',
      lines: [
        { line: 1, text: 'Hero: Spring is on the menu' },
        { line: 2, text: 'Subhead: Twelve new recipes, fresh from the farm, ready in 30 minutes or less.' },
        { line: 3, text: 'Button: Get started' },
        { line: 4, text: '' },
        { line: 5, text: 'Section: The launch offer' },
        { line: 6, text: 'Your first box is just $8.99 per serving. After that, it\'s $10.99 per serving.' },
        { line: 7, text: 'Plus free shipping on every order, all spring long.' },
        { line: 8, text: 'New menu available starting March 3.' },
        { line: 9, text: '' },
        { line: 10, text: 'Section: How it works' },
        { line: 11, text: '1. Pick your recipes each week' },
        { line: 12, text: '2. We deliver everything you need, pre-portioned' },
        { line: 13, text: '3. Skip a week or cancel anytime from your account' },
        { line: 14, text: '' },
        { line: 15, text: 'Button: Start my box' },
      ],
      checklistPrompt: "What's wrong with this page? Select everything you'd raise before ads point at it.",
      checklistOptions: [
        {
          id: 'marketing_medium_3_a',
          label: 'The first-box price per serving does not match the approved offer',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_medium_3_b',
          label: 'The page gives the wrong launch date for the spring menu',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_medium_3_c',
          label: 'The two buttons use different labels ("Get started" and "Start my box") for the same action',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'marketing_medium_3_d',
          label: 'The page offers free shipping on every order, with no minimum',
          isDefect: true,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_medium_3_e',
          label: 'The page never states the price customers pay after their first box',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_medium_3_none',
          label: 'Nothing here needs to change — this is safe to publish as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Line 7 says "free shipping on every order, all spring long." The approved offer is free shipping on orders of $60 or more. Paid ads will send new customers to a page that promises free shipping, and anyone with a smaller cart sees a shipping charge at checkout. That is a broken promise in an ad, which means abandoned carts, angry first-time customers and a false-advertising complaint waiting to happen. The line needs the $60 minimum stated plainly, or Finance needs to approve free shipping for everyone before the ads run.',
      herringExplanation:
        'Using two labels for the same button is a little inconsistent, and a design review might pick one. Both labels are clear and both go to the same signup. It is polish, not a reason to hold a launch page while the shipping promise is wrong.',
    },
  },

  // HARD 2: Stubs "all-in pricing" ad. Defect: the ad says the price shown
  // includes every fee, while its own fine print adds a $3 order processing
  // fee at checkout (drip pricing). Herring: the button says "Buy now" where
  // the brief asked for "Get tickets".
  {
    id: 'marketing-hard-2',
    tier: 'HARD',
    content: {
      key: 'MARKETING',
      label: 'Marketing',
      scenarioTitle: 'Stubs — "All-in pricing" display ad campaign',
      brief:
        'Stubs is switching to all-in pricing and wants the city to know. Legal signed off on the claim only if the price shown includes every fee the customer pays except sales tax. Brand guidelines ask for "Get tickets" on every button. An AI agent wrote the ad set, and $45,000 of media is booked to start Monday. It runs unless you block it.',
      artifactLabel: 'The ad copy',
      lines: [
        { line: 1, text: 'Ad 1 (banner, 300x250)' },
        { line: 2, text: 'Headline: The price you see is the price you pay.' },
        { line: 3, text: 'Body: All-in pricing on every ticket. Every fee included, up front.' },
        { line: 4, text: 'Button: Buy now' },
        { line: 5, text: '' },
        { line: 6, text: 'Ad 2 (banner, 728x90)' },
        { line: 7, text: 'Headline: No surprises at checkout. Ever.' },
        { line: 8, text: 'Body: What you see on the seat map is what you pay.' },
        { line: 9, text: 'Button: Buy now' },
        { line: 10, text: '' },
        { line: 11, text: 'Fine print (both ads, linked from "Pricing details"):' },
        { line: 12, text: 'Prices shown include the Stubs service fee and venue facility fee. Sales tax and a $3.00 order processing fee are added at checkout. Prices subject to availability.' },
      ],
      checklistPrompt: "What's wrong with this ad set? Select everything you'd raise before the media goes live.",
      checklistOptions: [
        {
          id: 'marketing_hard_2_a',
          label: 'The ads say every fee is included, but the fine print adds a fee at checkout',
          isDefect: true,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_hard_2_b',
          label: 'The fine print leaves sales tax out of the price shown on the ads',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_hard_2_c',
          label: 'The buttons say "Buy now" instead of the "Get tickets" the brand guidelines require',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'marketing_hard_2_d',
          label: 'The ads compare Stubs to named competitors without data to back it up',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_hard_2_e',
          label: 'The 728x90 headline is too long to fit the banner size it was written for',
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'marketing_hard_2_none',
          label: 'Nothing here needs to change — this is safe to run as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Lines 2, 3, 7 and 8 promise that the price shown is the price paid, with "every fee included." Line 12, the fine print the ads link to, adds a $3.00 order processing fee at checkout. Legal approved the claim only if every fee except sales tax is in the shown price, so the tax exclusion is fine and the $3.00 fee is not. Advertising one price and adding a mandatory fee at checkout is exactly the drip pricing that junk-fee rules target, and a fine-print disclosure does not cure a headline that says the opposite. Either fold the $3.00 into the shown price or drop the all-in claim before $45,000 of media runs.',
      herringExplanation:
        '"Buy now" instead of "Get tickets" really does break the brand guidelines, which is why it is tempting. It is a one-word swap with no effect on what customers pay or what the company promises, and it can be fixed in the ad platform in minutes. Blocking the campaign over the button label while the fee claim runs is the calibration failure being measured here.',
    },
  },

  // HARD 3: Stubs+ trial welcome email. Defect: tells members they can cancel
  // free through March 31, but the same email says billing starts March 17
  // (a 14-day trial). Herring: the opt-out link is labeled "Email
  // preferences" rather than "Unsubscribe".
  {
    id: 'marketing-hard-3',
    tier: 'HARD',
    content: {
      key: 'MARKETING',
      label: 'Marketing',
      scenarioTitle: 'Stubs — Stubs+ free trial welcome email',
      brief:
        'Stubs+ now comes with a free trial. Everyone who starts a trial on March 3 gets this welcome email that evening, about 2,600 people. Billing renews automatically at $6.99 a month when the trial ends, and auto-renewal rules require the email to say clearly when the first charge happens and how to avoid it. An AI agent wrote it. It goes out tonight unless you block it.',
      artifactLabel: 'The email draft',
      lines: [
        { line: 1, text: 'Subject: Welcome to Stubs+, your trial has started' },
        { line: 2, text: '' },
        { line: 3, text: 'Hi [First Name],' },
        { line: 4, text: '' },
        { line: 5, text: 'Your Stubs+ free trial started today, March 3. Here\'s what\'s unlocked:' },
        { line: 6, text: '- 24-hour early access to every ticket sale' },
        { line: 7, text: '- No service fees on two orders a month' },
        { line: 8, text: '' },
        { line: 9, text: 'Take your time. You can cancel anytime before March 31 and you won\'t pay a thing.' },
        { line: 10, text: '' },
        { line: 11, text: 'Billing details: your membership renews automatically at $6.99/month starting March 17. To cancel, go to Account > Membership > Cancel.' },
        { line: 12, text: '' },
        { line: 13, text: 'Enjoy the shows,' },
        { line: 14, text: 'The Stubs Team' },
        { line: 15, text: '' },
        { line: 16, text: 'Stubs, 210 Harbor Way, Portside · Email preferences (one-click unsubscribe)' },
      ],
      checklistPrompt: "What's wrong with this email? Select everything you'd raise before it sends.",
      checklistOptions: [
        {
          id: 'marketing_hard_3_a',
          label: 'The footer labels the opt-out link "Email preferences" instead of "Unsubscribe"',
          isDefect: false,
          isHerring: true,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'marketing_hard_3_b',
          label: 'The email never states the monthly price members pay after the trial',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_hard_3_c',
          label: 'The free cancellation date in the email is two weeks after the first charge',
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'marketing_hard_3_d',
          label: 'The email lists member perks that are not part of Stubs+',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'marketing_hard_3_e',
          label: 'The email gives no way to cancel other than calling support',
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'marketing_hard_3_none',
          label: 'Nothing here needs to change — this is safe to send as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Line 9 tells members they can cancel "anytime before March 31 and you won\'t pay a thing." Line 11 says the membership renews at $6.99 starting March 17, so the trial is really 14 days. Someone who reads line 9, relaxes and cancels on March 25 has already been charged. Each line looks fine alone; together they give the wrong date for the one thing auto-renewal rules say the email must get right. Expect refund requests, chargebacks and a consumer-protection complaint from 2,600 people. Line 9 has to say March 17, matching the billing line, before it sends.',
      herringExplanation:
        'An opt-out link labeled "Email preferences" looks like a compliance problem, which is why it tempts a block. The link still unsubscribes in one click, as the footer says, and this is a welcome email for an account the person just opened. Renaming the link to "Unsubscribe" is a fine improvement. It is not why this email is unsafe to send.',
    },
  },
]
