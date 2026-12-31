export type ReviewLanguage = 'en' | 'sw';

export const REVIEW_CONSENT_VERSION = '2026-12-31-v1';

export type ReviewSubmissionErrorCode =
  | 'VALIDATION_ERROR'
  | 'CONSENT_REQUIRED'
  | 'SPAM_DETECTED'
  | 'RATE_LIMITED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'BACKEND_UNCONFIGURED'
  | 'DATABASE_ERROR'
  | 'NETWORK_ERROR';

export interface ReviewCopyDictionary {
  languageSwitchLabel: string;
  englishLabel: string;
  kiswahiliLabel: string;
  backToPortfolio: string;
  pageTitle: string;
  pageSubtitle: string;
  moderationNote: string;
  fields: {
    clientNameLabel: string;
    clientNamePlaceholder: string;
    organisationLabel: string;
    organisationPlaceholder: string;
    serviceLabel: string;
    servicePlaceholder: string;
    reviewTextLabel: string;
    reviewTextPlaceholder: string;
    reviewTextHelper: string;
    ratingLabel: string;
    ratingOptionalHint: string;
    ratingClear: string;
    ratingAriaLabel: (value: number) => string;
  };
  optionalBadge: string;
  requiredBadge: string;
  consent: {
    heading: string;
    body: string;
    checkboxPrefix: string;
    privacyNoticeLinkText: string;
    checkboxSuffix: string;
    fullStatementLabel: string;
  };
  submitButton: string;
  submittingButton: string;
  validation: {
    clientNameRequired: string;
    clientNameMin: string;
    clientNameMax: string;
    organisationMax: string;
    serviceRequired: string;
    serviceMin: string;
    serviceMax: string;
    reviewRequired: string;
    reviewMin: string;
    reviewMax: string;
    ratingInvalid: string;
    consentRequired: string;
  };
  success: {
    heading: string;
    message: string;
    submitAnother: string;
  };
  errors: {
    generic: string;
    network: string;
    rateLimited: (seconds?: number) => string;
    duplicateInProgress: string;
    unavailable: string;
    spamRejected: string;
    fixHighlighted: string;
  };
  privacyNotice: {
    title: string;
    closeLabel: string;
    paragraphs: readonly string[];
    removalContactPrefix: string;
    removalContactSuffix: string;
    updatedLabel: string;
  };
}

export const REVIEW_COPY: Record<ReviewLanguage, ReviewCopyDictionary> = {
  en: {
    languageSwitchLabel: 'Choose language',
    englishLabel: 'English',
    kiswahiliLabel: 'Kiswahili',
    backToPortfolio: 'Back to Portfolio',
    pageTitle: 'Share a Client Review',
    pageSubtitle:
      'Thank you for working with JEYCYN Solutions. Share your honest experience below — no account is needed.',
    moderationNote:
      'All submissions are reviewed by the site owner before appearing on the public website.',
    optionalBadge: 'Optional',
    requiredBadge: 'Required',
    fields: {
      clientNameLabel: 'Display name',
      clientNamePlaceholder: 'Name you would like shown publicly',
      organisationLabel: 'Organisation',
      organisationPlaceholder: 'Company, team, or organisation',
      serviceLabel: 'Service or project received',
      servicePlaceholder: 'e.g. Web application build, cloud setup, consulting',
      reviewTextLabel: 'Your review',
      reviewTextPlaceholder: 'Share what we worked on and how the experience went…',
      reviewTextHelper: 'Between 15 and 2,000 characters.',
      ratingLabel: 'Rating',
      ratingOptionalHint: 'Choose 1 to 5 stars, or leave blank.',
      ratingClear: 'Clear rating',
      ratingAriaLabel: (value) => `${value} out of 5 stars`,
    },
    consent: {
      heading: 'Publication consent',
      body:
        'I confirm that this review reflects my genuine experience. I agree that JEYCYN Solutions may publish my review and chosen display name on its website. I understand that I can request the removal of my published review.',
      checkboxPrefix: 'I have read the ',
      privacyNoticeLinkText: 'Privacy Notice',
      checkboxSuffix: '.',
      fullStatementLabel: 'Publication consent and Privacy Notice confirmation',
    },
    submitButton: 'Submit Review',
    submittingButton: 'Submitting…',
    validation: {
      clientNameRequired: 'Please enter the display name you would like shown.',
      clientNameMin: 'Display name must be at least 2 characters.',
      clientNameMax: 'Display name must be 120 characters or fewer.',
      organisationMax: 'Organisation must be 120 characters or fewer.',
      serviceRequired: 'Please tell us which service or project you received.',
      serviceMin: 'Service or project must be at least 2 characters.',
      serviceMax: 'Service or project must be 120 characters or fewer.',
      reviewRequired: 'Please write your review before submitting.',
      reviewMin: 'Please write at least 15 characters for your review.',
      reviewMax: 'Your review must be 2,000 characters or fewer.',
      ratingInvalid: 'Rating must be a whole number from 1 to 5.',
      consentRequired:
        'Please confirm publication consent and acknowledge the Privacy Notice before submitting.',
    },
    success: {
      heading: 'Thank you for your review',
      message:
        'Your submission has been received and placed in the review queue. It will not appear on the website until it has been approved by the owner.',
      submitAnother: 'Submit another review',
    },
    errors: {
      generic: 'We could not submit your review right now. Please try again shortly.',
      network: 'Network error. Please check your connection and try again.',
      rateLimited: (seconds) =>
        seconds
          ? `Too many review submissions were sent recently. Please wait ${seconds} seconds and try again.`
          : 'Too many review submissions were sent recently. Please wait a little while and try again.',
      duplicateInProgress:
        'A duplicate submission is already being processed. Please wait a moment and try again.',
      unavailable:
        'The review submission service is temporarily unavailable. Please try again later.',
      spamRejected:
        'This submission could not be accepted. Please review your text and submit again normally.',
      fixHighlighted: 'Please check the highlighted fields and try again.',
    },
    privacyNotice: {
      title: 'Privacy Notice — Client Reviews',
      closeLabel: 'Close Privacy Notice',
      paragraphs: [
        'When you submit a review, we collect only the details you choose to enter: your display name, optional organisation, service or project received, written review, and optional 1–5 rating.',
        'We also record your publication consent status, selected language (English or Kiswahili), consent wording version, and the date and time of submission so we have an accurate record of your permission.',
        'To help prevent spam and abuse, our server temporarily processes a one-way cryptographic hash of the network IP address. Raw IP addresses are not stored with your review.',
        'New submissions stay private in a pending queue until the site owner approves or rejects them. Only approved reviews are shown publicly, and consent metadata is never displayed publicly.',
        'We do not use review submissions for marketing and do not combine publication consent with marketing consent. You do not need an account to submit feedback.',
      ],
      removalContactPrefix:
        'You may request correction or removal of your submitted or published review at any time by emailing ',
      removalContactSuffix: '.',
      updatedLabel: `Consent wording version: ${REVIEW_CONSENT_VERSION}`,
    },
  },
  sw: {
    languageSwitchLabel: 'Chagua lugha',
    englishLabel: 'English',
    kiswahiliLabel: 'Kiswahili',
    backToPortfolio: 'Rudi kwenye Tovuti',
    pageTitle: 'Shiriki Maoni Yako',
    pageSubtitle:
      'Asante kwa kufanya kazi na JEYCYN Solutions. Tafadhali shiriki uzoefu wako halisi hapa chini — huhitaji kufungua akaunti.',
    moderationNote:
      'Maoni yote hupitiwa na mmiliki wa tovuti kabla ya kuchapishwa hadharani.',
    optionalBadge: 'Si lazima',
    requiredBadge: 'Lazima',
    fields: {
      clientNameLabel: 'Jina litakaloonyeshwa',
      clientNamePlaceholder: 'Jina unalopenda lionekane hadharani',
      organisationLabel: 'Taasisi au kampuni',
      organisationPlaceholder: 'Kampuni, timu, au taasisi yako',
      serviceLabel: 'Huduma au mradi uliopokea',
      servicePlaceholder: 'Mfano: Ujenzi wa tovuti, mfumo wa wingu, ushauri',
      reviewTextLabel: 'Maoni yako',
      reviewTextPlaceholder: 'Eleza tulichofanya pamoja na jinsi huduma ilivyokuwa…',
      reviewTextHelper: 'Kati ya herufi 15 na 2,000.',
      ratingLabel: 'Ukadiriaji',
      ratingOptionalHint: 'Chagua nyota 1 hadi 5, au acha wazi.',
      ratingClear: 'Ondoa ukadiriaji',
      ratingAriaLabel: (value) => `Nyota ${value} kati ya 5`,
    },
    consent: {
      heading: 'Idhini ya kuchapisha maoni',
      body:
        'Ninathibitisha kuwa maoni haya yanaeleza uzoefu wangu halisi. Ninakubali JEYCYN Solutions kuchapisha maoni yangu pamoja na jina nililochagua kwenye tovuti yake. Ninaelewa kuwa ninaweza kuomba maoni yangu yaliyochapishwa yaondolewe.',
      checkboxPrefix: 'Nimesoma ',
      privacyNoticeLinkText: 'Taarifa ya Faragha',
      checkboxSuffix: '.',
      fullStatementLabel: 'Idhini ya kuchapisha maoni na uthibitisho wa Taarifa ya Faragha',
    },
    submitButton: 'Tuma Maoni',
    submittingButton: 'Inatuma…',
    validation: {
      clientNameRequired: 'Tafadhali weka jina unalopenda lionekane.',
      clientNameMin: 'Jina linapaswa kuwa na angalau herufi 2.',
      clientNameMax: 'Jina lisizidi herufi 120.',
      organisationMax: 'Jina la taasisi au kampuni lisizidi herufi 120.',
      serviceRequired: 'Tafadhali taja huduma au mradi uliopokea.',
      serviceMin: 'Huduma au mradi unapaswa kuwa na angalau herufi 2.',
      serviceMax: 'Huduma au mradi usizidi herufi 120.',
      reviewRequired: 'Tafadhali andika maoni yako kabla ya kutuma.',
      reviewMin: 'Tafadhali andika angalau herufi 15 kwenye maoni yako.',
      reviewMax: 'Maoni yako yasizidi herufi 2,000.',
      ratingInvalid: 'Ukadiriaji unapaswa kuwa namba kamili kati ya 1 na 5.',
      consentRequired:
        'Tafadhali thibitisha idhini ya kuchapisha maoni na usome Taarifa ya Faragha kabla ya kutuma.',
    },
    success: {
      heading: 'Asante kwa maoni yako',
      message:
        'Maoni yako yamepokelewa na yamewekwa kwenye foleni ya ukaguzi. Hayatachapishwa kwenye tovuti hadi yaidhinishwe na mmiliki.',
      submitAnother: 'Tuma maoni mengine',
    },
    errors: {
      generic: 'Hatukuweza kutuma maoni yako kwa sasa. Tafadhali jaribu tena baada ya muda mfupi.',
      network: 'Hitilafu ya mtandao. Tafadhali kagua muunganisho wako na ujaribu tena.',
      rateLimited: (seconds) =>
        seconds
          ? `Maoni mengi yametumwa kwa muda mfupi. Tafadhali subiri sekunde ${seconds} kisha ujaribu tena.`
          : 'Maoni mengi yametumwa kwa muda mfupi. Tafadhali subiri kidogo kisha ujaribu tena.',
      duplicateInProgress:
        'Maoni haya tayari yanashughulikiwa. Tafadhali subiri kidogo na ujaribu tena.',
      unavailable:
        'Huduma ya kutuma maoni haipatikani kwa sasa. Tafadhali jaribu tena baadaye.',
      spamRejected:
        'Maoni haya hayakuweza kupokelewa. Tafadhali kagua maandishi yako na utume tena kawaida.',
      fixHighlighted: 'Tafadhali kagua sehemu zilizoonyeshwa na ujaribu tena.',
    },
    privacyNotice: {
      title: 'Taarifa ya Faragha — Maoni ya Wateja',
      closeLabel: 'Funga Taarifa ya Faragha',
      paragraphs: [
        'Unapotuma maoni, tunakusanya tu taarifa unazochagua kuweka: jina litakaloonyeshwa, taasisi au kampuni (si lazima), huduma au mradi uliopokea, maandishi ya maoni, na ukadiriaji wa nyota 1–5 (si lazima).',
        'Pia tunahifadhi rekodi ya idhini yako ya kuchapisha maoni, lugha uliyochagua (English au Kiswahili), toleo la maneno ya idhini, pamoja na tarehe na muda wa kutuma.',
        'Ili kuzuia ujumbe taka na matumizi mabaya, seva yetu huchakata alama ya siri ya njia moja (hash) ya anwani ya mtandao (IP). Anwani halisi ya IP haihifadhiwi pamoja na maoni yako.',
        'Maoni mapya hubaki ya faragha kwenye foleni ya ukaguzi hadi mmiliki wa tovuti ayakubali au kuyakataa. Ni maoni yaliyoidhinishwa pekee ndiyo huonekana hadharani, na taarifa za idhini hazionyeshwi hadharani.',
        'Hatutumii maoni yako kwa madhumuni ya matangazo wala hatuchanganyi idhini ya kuchapisha maoni na idhini ya masoko. Huhitaji akaunti ili kutuma maoni.',
      ],
      removalContactPrefix:
        'Unaweza kuomba kurekebisha au kuondoa maoni yako uliyotuma au yaliyochapishwa wakati wowote kwa kutuma barua pepe kwenda ',
      removalContactSuffix: '.',
      updatedLabel: `Toleo la idhini: ${REVIEW_CONSENT_VERSION}`,
    },
  },
};

export function mapReviewErrorCodeToMessage(
  language: ReviewLanguage,
  code: ReviewSubmissionErrorCode | string | undefined,
  retryAfterSeconds?: number
): string {
  const copy = REVIEW_COPY[language];
  switch (code) {
    case 'CONSENT_REQUIRED':
      return copy.validation.consentRequired;
    case 'VALIDATION_ERROR':
      return copy.errors.fixHighlighted;
    case 'SPAM_DETECTED':
      return copy.errors.spamRejected;
    case 'RATE_LIMITED':
      return copy.errors.rateLimited(retryAfterSeconds);
    case 'IDEMPOTENCY_CONFLICT':
      return copy.errors.duplicateInProgress;
    case 'BACKEND_UNCONFIGURED':
      return copy.errors.unavailable;
    case 'NETWORK_ERROR':
      return copy.errors.network;
    default:
      return copy.errors.generic;
  }
}
