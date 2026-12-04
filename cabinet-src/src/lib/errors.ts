/** What went wrong, in words a player can act on: never the server's own message. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Войдите в аккаунт ещё раз.',
  not_allowed: 'Это действие недоступно.',
  forbidden: 'Это действие недоступно.',
  session_not_found: 'Тренировка не найдена. Обновите расписание.',
  session_not_cancellable: 'Эту тренировку уже нельзя отменить.',
  makeup_not_owed: 'Для этой тренировки нет отработки.',
  makeup_unavailable: 'На это время записаться нельзя. Выберите другое.',
  last_admin: 'Это единственный администратор клуба. Удалить аккаунт можно, когда в клубе есть другой администратор.',
  makeup_too_late: 'Отработку нужно провести до конца срока абонемента.',
  replacement_not_offered: 'Клуб не предлагал замену для этой тренировки.',
  replacement_unavailable: 'На эту дату мест уже нет. Выберите другую.',
  nothing_to_pay: 'Сейчас нечего оплачивать.',
  first_name_required: 'Укажите имя.',
  message_not_editable: 'Это сообщение нельзя изменить.',
  payment_not_pending: 'Этот платёж уже обработан.',
  id_required: 'Не получилось отправить сообщение.',
  group_full: 'В группе нет свободных мест.',
  group_not_found: 'Группа не найдена. Обновите экран.',
  member_not_found: 'Игрока уже нет в этой группе. Обновите экран.',
  court_in_use: 'На этом корте ещё идут группы. Перенесите их на другой корт или удалите.',
  bad_range: 'Выберите другой период.',
  already_booked: 'В это время у вас уже есть тренировка. Выберите другое.',
  booking_not_found: 'Эта запись уже отменена. Обновите расписание.',
  session_not_restorable: 'Эту запись уже не вернуть.',
  session_full: 'Ваше место уже заняли. Вернуть запись не получится.',
  replacement_used: 'Замена уже прошла.',
  player_not_found: 'Игрок не найден. Обновите экран.',
  attendance_locked: 'Отметку уже нельзя изменить.',
  session_started: 'Тренировка уже началась.',
  session_not_started: 'Тренировка ещё не началась.',
  bad_level: 'Выберите уровень из списка.',
  invalid_status: 'Выберите статус из списка.',
  not_found: 'Не найдено. Обновите экран.',
  too_many_checks: 'Слишком много попыток. Попробуйте позже.',
  too_many_requests: 'Слишком много попыток. Попробуйте позже.',
  user_not_found: 'Аккаунт не найден.',
  bad_status: 'Выберите статус из списка.',
  invalid_level: 'Выберите уровень из списка.',
  invalid_phone: 'Проверьте номер телефона.',
  invalid_name: 'Укажите имя.',
  invalid_frequency: 'Выберите от 1 до 8 занятий в неделю.',
  same_frequency: 'Вы уже занимаетесь столько раз в неделю.',
  request_not_open: 'Запрос уже обработан. Обновите экран.',
  not_a_player: 'Это администратор клуба: его аккаунт удаляется только им самим, в «Настройках».',
  use_delete_account: 'Это ваш аккаунт. Удалите его в «Настройки» → «Конфиденциальность».',
};

export const NETWORK_MESSAGE = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
export const FALLBACK_MESSAGE = 'Не получилось. Попробуйте ещё раз.';

interface ServerError {
  message?: string;
  details?: string | null;
  code?: string;
  name?: string;
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const text = String((error as ServerError)?.message ?? error ?? '');
  const name = (error as ServerError)?.name ?? '';
  return (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    /Failed to fetch|NetworkError|Load failed|network|timed? ?out|fetch failed/i.test(text)
  );
}

/**
 * Whether a request failed before it left the browser, so that sending it once more, to another address, cannot do
 * anything twice. A request that ran out of time or was cut off may have reached the server: it is never repeated.
 */
export function neverSent(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const text = String((error as ServerError)?.message ?? error ?? '');
  const name = (error as ServerError)?.name ?? '';
  if (name === 'TimeoutError' || name === 'AbortError' || /time ?out|timed out|abort/i.test(text)) return false;
  return /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(text);
}

/** Whether a request ran out of time: it may have reached the server, so it is not repeated, but its address is suspect. */
export function timedOut(error: unknown): boolean {
  const text = String((error as ServerError)?.message ?? error ?? '');
  return (error as ServerError)?.name === 'TimeoutError' || /time ?out|timed out/i.test(text);
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (isNetworkError(error)) return new ApiError('network', NETWORK_MESSAGE);
  const server = (error ?? {}) as ServerError;
  const code = server.message ?? 'unknown';
  if (code === 'court_in_use' && server.details) {
    return new ApiError(code, `На этом корте ещё идут группы: ${server.details}. Перенесите их на другой корт или удалите.`);
  }
  if (code === 'group_full' && server.details && Number(server.details) > 0) {
    return new ApiError(code, `В группе свободно мест: ${server.details}. Выберите меньше игроков.`);
  }
  if (import.meta.env.DEV && !MESSAGES[code]) console.warn('Unmapped server error', error);
  return new ApiError(code, MESSAGES[code] ?? FALLBACK_MESSAGE);
}

export function messageOf(error: unknown): string {
  return toApiError(error).message;
}
