export type SupportedLanguageCode =
  | 'en' // English
  | 'ta' // Tamil
  | 'hi' // Hindi
  | 'te' // Telugu
  | 'kn' // Kannada
  | 'ml' // Malayalam
  | 'bn' // Bengali
  | 'mr' // Marathi
  | 'gu' // Gujarati
  | 'pa' // Punjabi
  | 'or' // Odia
  | 'as' // Assamese
  | 'ur' // Urdu (RTL)
  | 'sa' // Sanskrit
  | 'kok' // Konkani
  | 'mai' // Maithili
  | 'ne' // Nepali
  | 'sd' // Sindhi
  | 'doi' // Dogri
  | 'brx' // Bodo
  | 'mni' // Manipuri / Meitei
  | 'sat' // Santali (Ol Chiki)
  | 'ks'; // Kashmiri (RTL)

export interface LanguageMetadata {
  code: SupportedLanguageCode;
  name: string; // English name
  nativeName: string; // In native script
  script: string;
  isRTL: boolean;
  fontFamilyFallback: string;
  lineHeightMultiplier: number; // Compensate for tall vowel-signs in Indic scripts
  previewText: string;
}

export interface TranslationSchema {
  common: {
    app_name: string;
    save: string;
    cancel: string;
    edit: string;
    delete: string;
    search: string;
    loading: string;
    confirm: string;
    close: string;
    back: string;
    submit: string;
    retry: string;
    all: string;
    active: string;
    settled: string;
    due: string;
    required: string;
    optional: string;
    status: string;
    date: string;
    amount: string;
    actions: string;
    success: string;
    error: string;
    coming_soon: string;
  };
  nav: {
    home: string;
    customers: string;
    ledger: string;
    more: string;
    add_entry: string;
    shop_owner: string;
    customer: string;
    logout: string;
    admin_portal: string;
  };
  auth: {
    sign_in: string;
    sign_in_title: string;
    enter_mobile: string;
    enter_mobile_sub: string;
    mobile_placeholder: string;
    send_otp: string;
    verify_otp: string;
    enter_otp_code: string;
    resend_otp: string;
    demo_accounts: string;
    shop_owner_demo: string;
    customer_demo: string;
    verification_code_sent: string;
    invalid_mobile: string;
    invalid_otp: string;
  };
  dashboard: {
    title: string;
    overview: string;
    total_outstanding: string;
    total_credit: string;
    total_credit_given: string;
    payments_received: string;
    net_ledger: string;
    recent_activity: string;
    recent_activity_sub: string;
    active_customers: string;
    no_activity: string;
    no_activity_sub: string;
    switch_store: string;
  };
  transactions: {
    title: string;
    credit: string;
    debit: string;
    add_credit: string;
    add_debit: string;
    confirm_credit: string;
    confirm_debit: string;
    total_credit: string;
    total_debit: string;
    net_ledger: string;
    all_activity: string;
    filter_all: string;
    filter_credit: string;
    filter_debit: string;
    credit_given: string;
    debit_received: string;
    payment_received: string;
    credit_amount: string;
    debit_amount: string;
    item_note: string;
    item_note_placeholder: string;
    payment_mode: string;
    cash: string;
    upi: string;
    bank_transfer: string;
    reference_no: string;
    transaction_details: string;
    reversed: string;
    finalized: string;
    no_transactions: string;
    no_transactions_sub: string;
  };
  customers: {
    title: string;
    search_placeholder: string;
    add_customer: string;
    customer_name: string;
    customer_name_placeholder: string;
    mobile_number: string;
    mobile_placeholder: string;
    total_due: string;
    outstanding_balance: string;
    no_customers_found: string;
    no_customers_yet: string;
    add_first_customer: string;
    customer_details: string;
    customer_account: string;
    invite_customer: string;
    customer_app_linked: string;
    clear_search: string;
  };
  customer_portal: {
    title: string;
    my_khata: string;
    total_credit: string;
    total_debit: string;
    net_balance: string;
    full_history: string;
    no_bills: string;
    no_bills_sub: string;
  };
  stores: {
    title: string;
    store_management: string;
    active_store: string;
    primary_store: string;
    add_store: string;
    edit_store: string;
    delete_store: string;
    store_name: string;
    category: string;
    no_stores: string;
    create_first_store: string;
  };
  settings: {
    title: string;
    account: string;
    profile: string;
    edit_profile: string;
    phone: string;
    account_status: string;
    store_management: string;
    preferences: string;
    app_theme: string;
    theme_light: string;
    theme_dark: string;
    theme_system: string;
    language: string;
    select_language: string;
    language_subtitle: string;
    search_language: string;
    currency: string;
    currency_precision: string;
    security: string;
    sign_out_all: string;
    sign_out_all_desc: string;
    system_support: string;
    help_support: string;
    faq: string;
    privacy_policy: string;
    terms_conditions: string;
    about: string;
    app_version: string;
    powered_by: string;
    use_device_language: string;
  };
  dialogs: {
    confirm_action: string;
    logout_confirm_title: string;
    logout_confirm_msg: string;
    logout_all_confirm_title: string;
    logout_all_confirm_msg: string;
    delete_store_confirm_title: string;
    delete_store_confirm_msg: string;
  };
  validations: {
    valid_amount_required: string;
    customer_name_required: string;
    valid_mobile_required: string;
    store_name_required: string;
  };
}
