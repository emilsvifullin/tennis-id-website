/** The club's server: self-hosted Supabase on Timeweb Cloud in Novosibirsk, since 5 December 2026. */
export const API_ORIGIN = 'https://api.tennis-id.ru';

/** The project's public («publishable») key: safe in the browser, every call is checked by the server. */
export const PUBLISHABLE_KEY = 'sb_publishable_tQtzV7H6xImM5X2XhfqcJQ_yLnby7Xm';

/** The private bucket with the chat's photos and files, one folder per player. */
export const SUPPORT_BUCKET = 'tennis-support';

/** The chat asks the server this often while its live feed is down. */
export const CHAT_POLL_MS = 5000;

/**
 * Whether bills are paid on ЮKassa's page. Off while the club takes transfers: the checkout then does not open an
 * empty tab at the tap only to close it when the bill turns out to be a transfer. On, the tab opens at the tap (a tab
 * opened after the server's answer is blocked as a popup) and goes to the payment page once the bill exists.
 */
export const ONLINE_PAYMENTS = false;

/** Payment pages a bill's link may lead to: ЮKassa's and ЮMoney's, over HTTPS. */
export const PAYMENT_HOSTS: readonly string[] = ['yookassa.ru', 'yoomoney.ru'];

/** The public half of the club's Web Push key (VAPID); the private half is in the server's .env (VAPID_PRIVATE_KEY). */
export const VAPID_PUBLIC_KEY = 'BMmexiIna8olJ4pLAl3xC3HDJrKOO2W0d9Z5W4MqcmVee4pv3kAmBJuVKNhhPcxgh-9CbNtgsqY22WcCoB7DSLM';
