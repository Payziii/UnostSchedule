const { InputFile, InlineKeyboard } = require('grammy');
const { saveUser, graduateCourse, graduateGroup, promoteGroup, getUser, toggleNotification, toggleTableType, deleteUser, countUsersByFilter } = require('../db');
const { getWeekImage, getTodayImage, getTomorrowImage, getTodayDayName, isOverloadedError } = require('../api');
const { isAdmin, GROUPS_CONFIG, daysOfWeek, GRADUATED_COURSE, graduatedLabel, isGraduated } = require('../config');
const { groupKeyboard, gradCourseKeyboard, gradGroupKeyboard, mainKeyboard, courseKeyboard } = require('../keyboards');
const { broadcastState, broadcastTypeKeyboard, recapConfirmation, runRecapBroadcast } = require('../broadcast');
const { graduateState, promoteState } = require('./commands');

const gradConfirmKeyboard = () => new InlineKeyboard()
  .text('Подтвердить', 'grad_confirm').row()
  .text('Отмена', 'grad_cancel');

const settingsKeyboard = (user) => {
  const isNewTable = user && user.table_type === 'new';
  const tableLabel = isNewTable ? '✨ Вид таблиц: Новый' : '📋 Вид таблиц: Старый';
  const promoIcon = user.promo_notifications === 1 ? '✅' : '❌';
  const systemIcon = user.system_notifications === 1 ? '✅' : '❌';
  const scheduleIcon = user.schedule_change_notifications === 1 ? '✅' : '❌';
  return new InlineKeyboard()
    .text(tableLabel, 'settings_table_type').row()
    .text(`${promoIcon} Рекламные увед.`, 'settings_promo').row()
    .text(`${systemIcon} Системные увед.`, 'settings_system').row()
    .text(`${scheduleIcon} Увед. об изменениях`, 'settings_schedule').row()
    .text('◀️ Назад', 'settings_back');
};

const broadcastTypeLabels = {
  promo: '📢 Рекламная',
  system: '⚙️ Системная',
  mandatory: '🔔 Обязательная',
  recap: '🎁 Рекап',
};

async function showBroadcastAudience(ctx, state) {
  const type = state.notificationType;
  const isRecap = type === 'recap';
  state.stage = 'choose_target';
  state.filter = isRecap ? { activeOnly: true } : {};

  const count = await countUsersByFilter(state.filter, type);
  const keyboard = new InlineKeyboard()
    .text('Всем', 'bc_all').row()
    .text('По курсу', 'bc_course').row()
    .text('По группе', 'bc_group').row()
    .text('По ID пользователя', 'bc_id').row();
  if (!isRecap) keyboard.text('Выпустившимся', 'bc_graduated').row();
  keyboard.text('◀️ Назад', 'bc_back_type').row().text('Отмена', 'bc_cancel');

  await ctx.editMessageText(
    `Тип рассылки: *${broadcastTypeLabels[type]}*\n\nРассылку получат *${count}* пользователей\n\nВыберите аудиторию:`,
    { parse_mode: 'Markdown', reply_markup: keyboard }
  );
}

const registerCallbacks = (bot) => {

  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data;
    const userId = ctx.from.id;

    // --- Профиль: настройки ---
    if (data === 'profile_settings') {
      const user = await getUser(userId);
      if (!user) return ctx.answerCallbackQuery({ text: 'Профиль не найден', show_alert: true });

      await ctx.editMessageText(
        `⚙️ *Настройки*\n\n` +
        `Управляйте параметрами бота и уведомлениями:\n\n` +
        `• *Вид таблиц* — вид таблицы расписания (старый / новый)\n` +
        `• *Рекламные* — реклама и рекомендации\n` +
        `• *Системные* — новости о функциях бота\n` +
        `• *Об изменениях* — обновления расписания (основная функция бота)\n\n` +
        `✅ — включено | ❌ — отключено`,
        { parse_mode: 'Markdown', reply_markup: settingsKeyboard(user) }
      );
      return ctx.answerCallbackQuery();
    }

    // --- Профиль: сменить группу ---
    if (data === 'profile_restart') {
      await deleteUser(userId);
      await ctx.editMessageText('Группа очищена. Выберите новую группу:', {
        reply_markup: courseKeyboard()
      });
      return ctx.answerCallbackQuery('✅ Группа сброшена');
    }

    // --- Настройки: переключение вида таблиц ---
    if (data === 'settings_table_type') {
      const newValue = await toggleTableType(userId);
      const user = await getUser(userId);
      await ctx.editMessageReplyMarkup({ reply_markup: settingsKeyboard(user) });
      return ctx.answerCallbackQuery(newValue === 'new' ? '✨ Включен новый вид таблиц' : '📋 Включен старый вид таблиц');
    }

    // --- Настройки: переключение уведомлений ---
    if (data === 'settings_promo' || data === 'settings_system' || data === 'settings_schedule') {
      const typeMap = { 'settings_promo': 'promo', 'settings_system': 'system', 'settings_schedule': 'schedule' };
      const type = typeMap[data];
      const newValue = await toggleNotification(userId, type);
      const user = await getUser(userId);

      const statusText = newValue === 1 ? 'включены' : 'отключены';
      const typeTextMap = { 'promo': 'Рекламные', 'system': 'Системные', 'schedule': 'Уведомления об изменениях' };
      const typeText = typeTextMap[type];

      await ctx.editMessageReplyMarkup({ reply_markup: settingsKeyboard(user) });
      return ctx.answerCallbackQuery(`${typeText} ${statusText}`);
    }

    // --- Настройки: назад ---
    if (data === 'settings_back') {
      const user = await getUser(userId);
      if (!user?.course) return ctx.answerCallbackQuery({ text: 'Профиль не найден', show_alert: true });

      const label = isGraduated(user.course) ? graduatedLabel(user.group_name) : user.group_name;
      const keyboard = new InlineKeyboard()
        .text('⚙️ Настройки', 'profile_settings').row()
        .text('🔄 Сменить группу', 'profile_restart');

      await ctx.editMessageText(
        `👤 *Ваш профиль*\n\nГруппа: *${label}*\nКурс: *${user.course}*\nВид таблиц: *${user.table_type === 'new' ? 'новый' : 'старый'}*`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    // --- Выбор курса ---
    if (data.startsWith('course_')) {
      const course = data.replace('course_', '');
      if (!GROUPS_CONFIG[course] || course === GRADUATED_COURSE) return ctx.answerCallbackQuery('❌ Курс не найден.');
      await ctx.editMessageText(`📖 Теперь выберите группу:`, {
        parse_mode: 'Markdown',
        reply_markup: groupKeyboard(course),
      });
      return ctx.answerCallbackQuery();
    }

    // --- Выбор группы ---
    if (data.startsWith('group_')) {
      const [, course, group] = data.split('_');
      if (course === GRADUATED_COURSE) return ctx.answerCallbackQuery('❌ Группа не найдена.');
      await saveUser(userId, course, group);
      await ctx.editMessageText(
        `Отлично! Ваша группа: *${group}*\n\n` +
        `Используйте:\n/today — сегодня\n/tomorrow — завтра\n/week — неделя`,
        { parse_mode: 'Markdown' }
      );
      await ctx.reply('Используйте кнопки ниже для быстрого доступа:', { reply_markup: mainKeyboard() });
      return ctx.answerCallbackQuery('✅ Группа сохранена!');
    }

    // --- Инлайн: неделя ---
    if (data.startsWith('show_week_')) {
      const group = data.substring(10);
      try {
        const user = await getUser(userId);
        const extraParams = user?.table_type === 'new' ? { table: 'new' } : {};
        const buffer = await getWeekImage(group, extraParams);
        await ctx.editMessageMedia({
          type: 'photo',
          media: new InputFile(buffer, 'week_schedule.png'),
          caption: `Расписание на неделю для ${group}`,
          parse_mode: 'Markdown',
        });
      } catch (err) {
        let text;
        if (isOverloadedError(err)) {
          text = '⏳ Сервер перегружен, попробуйте через пару секунд';
        } else if (err.message.includes('Расписание не найдено')) {
          text = '📅 Расписание не найдено.';
        } else {
          text = '❌ Ошибка API или сети.';
        }
        await ctx.answerCallbackQuery({ text, show_alert: true });
      }
      return ctx.answerCallbackQuery();
    }

    // --- Инлайн: сегодня ---
    if (data.startsWith('show_today_')) {
      const group = data.substring(11);
      try {
        const user = await getUser(userId);
        const extraParams = user?.table_type === 'new' ? { table: 'new' } : {};
        const buffer = await getTodayImage(group, extraParams);
        const day = getTodayDayName();
        await ctx.editMessageMedia({
          type: 'photo',
          media: new InputFile(buffer, 'schedule.png'),
          caption: `Расписание на сегодня — ${day} для ${group}`,
          parse_mode: 'Markdown',
        });
      } catch (err) {
        let text;
        if (isOverloadedError(err)) {
          text = '⏳ Сервер перегружен, попробуйте через пару секунд';
        } else if (err.message.includes('Расписание не найдено')) {
          text = '📅 Расписание не найдено.';
        } else {
          text = '❌ Ошибка API или сети.';
        }
        await ctx.answerCallbackQuery({ text, show_alert: true });
      }
      return ctx.answerCallbackQuery();
    }

    // --- Инлайн: завтра ---
    if (data.startsWith('show_tomorrow_')) {
      const group = data.substring(14);
      try {
        const user = await getUser(userId);
        const extraParams = user?.table_type === 'new' ? { table: 'new' } : {};
        const buffer = await getTomorrowImage(group, extraParams);
        const now = new Date();
        now.setDate(now.getDate() + 1);
        const day = new Intl.DateTimeFormat('ru-RU', {
          timeZone: 'Asia/Yekaterinburg',
          weekday: 'long',
        }).format(now).toUpperCase();
        await ctx.editMessageMedia({
          type: 'photo',
          media: new InputFile(buffer, 'schedule.png'),
          caption: `Расписание на завтра — ${day} для ${group}`,
          parse_mode: 'Markdown',
        });
      } catch (err) {
        let text;
        if (isOverloadedError(err)) {
          text = '⏳ Сервер перегружен, попробуйте через пару секунд';
        } else if (err.message.includes('Расписание не найдено')) {
          text = '📅 Расписание не найдено.';
        } else {
          text = '❌ Ошибка API или сети.';
        }
        await ctx.answerCallbackQuery({ text, show_alert: true });
      }
      return ctx.answerCallbackQuery();
    }

    // --- Далее только для админов ---
    if (!isAdmin(userId)) {
      return ctx.answerCallbackQuery({ text: 'Недостаточно прав.', show_alert: true });
    }

    const state = broadcastState.get(userId);
    if (!state && data.startsWith('bc_')) {
      return ctx.answerCallbackQuery({ text: 'Сессия не найдена. Введите /broadcast', show_alert: true });
    }

    if (data.startsWith('bc_type_')) {
      const type = data.slice('bc_type_'.length);
      if (state.stage !== 'choose_type' || !Object.hasOwn(broadcastTypeLabels, type)) {
        return ctx.answerCallbackQuery();
      }
      state.notificationType = type;
      await showBroadcastAudience(ctx, state);
      return ctx.answerCallbackQuery();
    }

    if (data === 'bc_back_type') {
      broadcastState.set(userId, { stage: 'choose_type', filter: {} });
      await ctx.editMessageText('Выберите тип рассылки:', { reply_markup: broadcastTypeKeyboard() });
      return ctx.answerCallbackQuery();
    }

    if (data.startsWith('bc_recap_confirm:')) {
      if (state.stage !== 'confirm_recap' || data !== state.recapConfirmation) {
        return ctx.answerCallbackQuery('Подтверждение устарело.');
      }
      broadcastState.delete(userId);
      await ctx.answerCallbackQuery();
      await ctx.editMessageText('🎁 Запускаю рассылку рекапа…');
      runRecapBroadcast(bot, userId, state.filter).catch((err) => {
        console.error('Ошибка рассылки рекапа:', err);
        return bot.api.sendMessage(userId, '❌ Произошла ошибка при рассылке рекапа.').catch(console.error);
      });
      return;
    }

    if (state?.notificationType === 'recap' && /^bc_(graduated$|keyboard_|method_|back_keyboard$)/.test(data)) {
      return ctx.answerCallbackQuery();
    }

    // --- Перевод в выпустившиеся ---
    if (data === 'grad_cancel') {
      graduateState.delete(userId);
      await ctx.editMessageText('Перевод отменён.');
      return ctx.answerCallbackQuery();
    }

    if (data.startsWith('grad_')) {
      const grad = graduateState.get(userId);
      if (!grad) {
        return ctx.answerCallbackQuery({ text: 'Сессия не найдена. Введите /graduate', show_alert: true });
      }

      if (data === 'grad_mode_course' || data === 'grad_mode_group') {
        grad.mode = data === 'grad_mode_course' ? 'course' : 'group';
        graduateState.set(userId, grad);
        await ctx.editMessageText(
          grad.mode === 'course'
            ? '🎓 Выберите курс — будут переведены *все* его группы:'
            : '🎓 Выберите курс выпускающейся группы:',
          { parse_mode: 'Markdown', reply_markup: gradCourseKeyboard() }
        );
        return ctx.answerCallbackQuery();
      }

      if (data.startsWith('grad_course_')) {
        const course = data.replace('grad_course_', '');
        if (!GROUPS_CONFIG[course] || course === GRADUATED_COURSE) {
          return ctx.answerCallbackQuery({ text: 'Курс не найден.', show_alert: true });
        }
        grad.course = course;
        graduateState.set(userId, grad);

        if (grad.mode === 'group') {
          await ctx.editMessageText(`🎓 Выберите группу *${course}* курса:`, {
            parse_mode: 'Markdown',
            reply_markup: gradGroupKeyboard(course),
          });
          return ctx.answerCallbackQuery();
        }

        await ctx.editMessageText(
          `🎓 Перевести *весь ${course} курс* (${GROUPS_CONFIG[course].length} групп) в *${graduatedLabel(grad.year)}*?\n\nЭто действие необратимо.`,
          { parse_mode: 'Markdown', reply_markup: gradConfirmKeyboard() }
        );
        return ctx.answerCallbackQuery();
      }

      if (data.startsWith('grad_group_')) {
        const [course, index] = data.replace('grad_group_', '').split('_');
        const group = GROUPS_CONFIG[course]?.[Number(index)];
        if (!group) return ctx.answerCallbackQuery({ text: 'Группа не найдена.', show_alert: true });

        grad.group = group;
        graduateState.set(userId, grad);
        await ctx.editMessageText(
          `🎓 Перевести группу *${group}* (${course} курс) в *${graduatedLabel(grad.year)}*?\n\nЭто действие необратимо.`,
          { parse_mode: 'Markdown', reply_markup: gradConfirmKeyboard() }
        );
        return ctx.answerCallbackQuery();
      }

      if (data === 'grad_confirm') {
        if (!grad.mode || !grad.course || (grad.mode === 'group' && !grad.group)) {
          return ctx.answerCallbackQuery({ text: 'Выбор не завершён. Введите /graduate', show_alert: true });
        }
        graduateState.delete(userId);

        try {
          const moved = grad.mode === 'group'
            ? await graduateGroup(grad.group, GRADUATED_COURSE, grad.year)
            : await graduateCourse(grad.course, GRADUATED_COURSE, grad.year);
          const target = grad.mode === 'group' ? `группа *${grad.group}*` : `весь *${grad.course} курс*`;
          await ctx.editMessageText(
            `🎓 Переведено пользователей: *${moved}*\nКого: ${target}\nНовый статус: *${graduatedLabel(grad.year)}*`,
            { parse_mode: 'Markdown' }
          );
        } catch (err) {
          console.error('Ошибка /graduate:', err);
          await ctx.editMessageText('❌ Ошибка при переводе пользователей.');
        }
        return ctx.answerCallbackQuery();
      }
    }

    if (data === 'bc_cancel') {
      broadcastState.delete(userId);
      await ctx.editMessageText('Рассылка отменена.');
      return ctx.answerCallbackQuery();
    }

    if (data === 'bc_all') {
      if (state.notificationType === 'recap') {
        state.filter = { activeOnly: true };
        await ctx.editMessageText(...await recapConfirmation(state, 'все пользователи с выбранной учебной группой'));
        return ctx.answerCallbackQuery();
      }

      const notifType = state.notificationType === 'mandatory' ? null : state.notificationType;
      const count = await countUsersByFilter({}, notifType);

      Object.assign(state, { mode: 'all', filter: {}, stage: 'confirm_keyboard' });
      broadcastState.set(userId, state);

      const keyboard = new InlineKeyboard()
        .text('✅ С клавиатурой', 'bc_keyboard_yes').row()
        .text('❌ Без клавиатуры', 'bc_keyboard_no').row()
        .text('◀️ Назад', 'bc_back_target');

      await ctx.editMessageText(
        `Аудитория: *все пользователи*\nРассылку получат *${count}* пользователей\n\n` +
        `Добавить клавиатуру к рассылке?\n_(Отправит дополнительное сообщение с кнопками быстрого доступа)_`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    if (data === 'bc_course') {
      Object.assign(state, { mode: 'course', stage: 'await_course' });
      broadcastState.set(userId, state);

      const keyboard = new InlineKeyboard().text('◀️ Назад', 'bc_back_target');
      await ctx.editMessageText('Аудитория: *по курсу*.\n\nНапишите название курса.', {
        parse_mode: 'Markdown',
        reply_markup: keyboard
      });
      return ctx.answerCallbackQuery();
    }

    if (data === 'bc_group') {
      Object.assign(state, { mode: 'group', stage: 'await_group' });
      broadcastState.set(userId, state);

      const keyboard = new InlineKeyboard().text('◀️ Назад', 'bc_back_target');
      await ctx.editMessageText('Аудитория: *по группе*.\n\nНапишите название группы.', {
        parse_mode: 'Markdown',
        reply_markup: keyboard
      });
      return ctx.answerCallbackQuery();
    }

    if (data === 'bc_id') {
      if (state.stage !== 'choose_target') return ctx.answerCallbackQuery();

      Object.assign(state, { mode: 'user', stage: 'await_user_id' });
      const keyboard = new InlineKeyboard().text('◀️ Назад', 'bc_back_target');
      await ctx.editMessageText('Введите числовой Telegram ID пользователя.', { reply_markup: keyboard });
      return ctx.answerCallbackQuery();
    }

    if (data === 'bc_graduated') {
      const notifType = state.notificationType === 'mandatory' ? null : state.notificationType;
      const count = await countUsersByFilter({ course: GRADUATED_COURSE }, notifType);

      Object.assign(state, { mode: 'graduated', filter: { course: GRADUATED_COURSE }, stage: 'confirm_keyboard' });
      broadcastState.set(userId, state);

      const keyboard = new InlineKeyboard()
        .text('✅ С клавиатурой', 'bc_keyboard_yes').row()
        .text('❌ Без клавиатуры', 'bc_keyboard_no').row()
        .text('◀️ Назад', 'bc_back_target');

      await ctx.editMessageText(
        `Аудитория: *выпустившиеся*\nРассылку получат *${count}* пользователей\n\n` +
        `Добавить клавиатуру к рассылке?\n_(Отправит дополнительное сообщение с кнопками быстрого доступа)_`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    // --- Broadcast: выбор с клавиатурой или без ---
    if (data === 'bc_keyboard_yes' || data === 'bc_keyboard_no') {
      if (state.stage !== 'confirm_keyboard') return ctx.answerCallbackQuery();

      state.withKeyboard = data === 'bc_keyboard_yes';
      state.stage = 'choose_send_method';
      broadcastState.set(userId, state);

      const keyboard = new InlineKeyboard()
        .text('📋 Копированием', 'bc_method_copy').row()
        .text('↗️ Пересылкой', 'bc_method_forward').row()
        .text('◀️ Назад', 'bc_back_keyboard');

      await ctx.editMessageText(
        `${state.withKeyboard ? '✅ С клавиатурой' : '❌ Без клавиатуры'}\n\nВыберите способ отправки:\n` +
        `• *Копированием* — сообщение отправится как новое (от имени бота)\n` +
        `• *Пересылкой* — сообщение будет переслано (видно источник, подходит для опросов, постов и т.д.)`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    // --- Broadcast: выбор способа отправки ---
    if (data === 'bc_method_copy' || data === 'bc_method_forward') {
      if (state.stage !== 'choose_send_method') return ctx.answerCallbackQuery();

      state.sendMethod = data === 'bc_method_forward' ? 'forward' : 'copy';
      state.stage = 'await_text';
      broadcastState.set(userId, state);

      const methodLabel = state.sendMethod === 'forward' ? '↗️ Пересылкой' : '📋 Копированием';
      await ctx.editMessageText(
        `Способ отправки: *${methodLabel}*\n\nОтправьте сообщение для рассылки.`,
        { parse_mode: 'Markdown' }
      );
      return ctx.answerCallbackQuery();
    }

    // --- Broadcast: вернуться к выбору клавиатуры ---
    if (data === 'bc_back_keyboard') {
      if (state.stage !== 'choose_send_method') return ctx.answerCallbackQuery();

      state.stage = 'confirm_keyboard';
      state.sendMethod = undefined;
      broadcastState.set(userId, state);

      const notifType = state.notificationType === 'mandatory' ? null : state.notificationType;
      const count = await countUsersByFilter(state.filter, notifType);

      const modeLabels = {
        all: 'все пользователи',
        course: `курс ${state.filter.course || ''}`,
        group: `группа ${state.filter.group_name || ''}`,
        graduated: 'выпустившиеся',
        user: `пользователь с ID ${state.filter.user_id}`,
      };
      const audience = modeLabels[state.mode] || 'все пользователи';

      const keyboard = new InlineKeyboard()
        .text('✅ С клавиатурой', 'bc_keyboard_yes').row()
        .text('❌ Без клавиатуры', 'bc_keyboard_no').row()
        .text('◀️ Назад', 'bc_back_target');

      await ctx.editMessageText(
        `Аудитория: *${audience}*\nРассылку получат *${count}* пользователей\n\n` +
        `Добавить клавиатуру к рассылке?\n_(Отправит дополнительное сообщение с кнопками быстрого доступа)_`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    // --- Broadcast: вернуться к выбору аудитории ---
    if (data === 'bc_back_target') {
      if (!state.notificationType) return ctx.answerCallbackQuery();
      await showBroadcastAudience(ctx, state);
      return ctx.answerCallbackQuery();
    }

    // --- Перевод группы на следующий курс ---
    if (data === 'promo_cancel') {
      promoteState.delete(userId);
      await ctx.editMessageText('Перевод отменён.');
      return ctx.answerCallbackQuery();
    }

    if (data.startsWith('promo_from_')) {
      const fromCourse = data.replace('promo_from_', '');
      if (!GROUPS_CONFIG[fromCourse] || fromCourse === GRADUATED_COURSE) {
        return ctx.answerCallbackQuery({ text: 'Курс не найден.', show_alert: true });
      }

      const promo = promoteState.get(userId) || {};
      promo.fromCourse = fromCourse;
      promoteState.set(userId, promo);

      const keyboard = new InlineKeyboard();
      GROUPS_CONFIG[fromCourse].forEach((group, index) => {
        keyboard.text(group, `promo_group_${fromCourse}_${index}`).row();
      });
      keyboard.text('Отмена', 'promo_cancel');

      await ctx.editMessageText(
        `📚 Выберите группу с *${fromCourse}* курса для перевода:`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    if (data.startsWith('promo_group_')) {
      const [fromCourse, index] = data.replace('promo_group_', '').split('_');
      const fromGroup = GROUPS_CONFIG[fromCourse]?.[Number(index)];
      if (!fromGroup) {
        return ctx.answerCallbackQuery({ text: 'Группа не найдена.', show_alert: true });
      }

      const promo = promoteState.get(userId) || {};
      promo.fromGroup = fromGroup;
      promoteState.set(userId, promo);

      const keyboard = new InlineKeyboard()
        .text('1 курс', 'promo_to_1').row()
        .text('2 курс', 'promo_to_2').row()
        .text('3 курс', 'promo_to_3').row()
        .text('4 курс', 'promo_to_4').row()
        .text('Отмена', 'promo_cancel');

      await ctx.editMessageText(
        `📚 Группа *${fromGroup}* (${fromCourse} курс)\n\nВыберите *новый* курс:`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    if (data.startsWith('promo_to_')) {
      const toCourse = data.replace('promo_to_', '');
      if (!GROUPS_CONFIG[toCourse] || toCourse === GRADUATED_COURSE) {
        return ctx.answerCallbackQuery({ text: 'Курс не найден.', show_alert: true });
      }

      const promo = promoteState.get(userId) || {};
      promo.toCourse = toCourse;
      promoteState.set(userId, promo);

      const keyboard = new InlineKeyboard();
      GROUPS_CONFIG[toCourse].forEach((group, index) => {
        keyboard.text(group, `promo_target_${toCourse}_${index}`).row();
      });
      keyboard.text('Отмена', 'promo_cancel');

      await ctx.editMessageText(
        `📚 Выберите новую группу на *${toCourse}* курсе:`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    if (data.startsWith('promo_target_')) {
      const [toCourse, index] = data.replace('promo_target_', '').split('_');
      const toGroup = GROUPS_CONFIG[toCourse]?.[Number(index)];
      if (!toGroup) {
        return ctx.answerCallbackQuery({ text: 'Группа не найдена.', show_alert: true });
      }

      const promo = promoteState.get(userId) || {};
      promo.toGroup = toGroup;
      promoteState.set(userId, promo);

      const keyboard = new InlineKeyboard()
        .text('Подтвердить', 'promo_confirm').row()
        .text('Отмена', 'promo_cancel');

      await ctx.editMessageText(
        `📚 Перевести всех студентов:\n` +
        `Из: *${promo.fromGroup}* (${promo.fromCourse} курс)\n` +
        `В: *${toGroup}* (${toCourse} курс)\n\n` +
        `Это действие необратимо.`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
      return ctx.answerCallbackQuery();
    }

    if (data === 'promo_confirm') {
      const promo = promoteState.get(userId);
      if (!promo || !promo.fromGroup || !promo.toCourse || !promo.toGroup) {
        return ctx.answerCallbackQuery({ text: 'Сессия не найдена. Введите /promote', show_alert: true });
      }
      promoteState.delete(userId);

      try {
        const moved = await promoteGroup(promo.fromGroup, promo.toCourse, promo.toGroup);
        await ctx.editMessageText(
          `📚 Переведено пользователей: *${moved}*\nИз группы: *${promo.fromGroup}*\nВ группу: *${promo.toGroup}* (${promo.toCourse} курс)`,
          { parse_mode: 'Markdown' }
        );
      } catch (err) {
        console.error('Ошибка /promote:', err);
        await ctx.editMessageText('❌ Ошибка при переводе пользователей.');
      }
      return ctx.answerCallbackQuery();
    }
  });

};

module.exports = { registerCallbacks };
