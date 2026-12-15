const { isAdmin, daysOfWeek, isGraduated, graduatedLabel } = require('../config');
const { broadcastState, recapConfirmation, runBroadcast } = require('../broadcast');
const { getUser, countUsersByFilter, logView } = require('../db');
const { getTodayImage, getTomorrowImage, getWeekImage, getTodayDayName, getScheduleErrorMessage } = require('../api');
const { InputFile, InlineKeyboard, InputMediaBuilder } = require('grammy');
const { mainKeyboard } = require('../keyboards');

const graduatedNotice = (year) =>
  `🎓 Вы выпустились в ${year} году.\nЧтобы выбрать группу заново — /restart`;

const registerMessages = (bot) => {

  bot.hears('🗓️ Сегодня', async (ctx) => {
    const user = await getUser(ctx.from.id);
    if (!user?.course) return ctx.reply('❌ Сначала выберите группу: /start');
    if (isGraduated(user.course)) return ctx.reply(graduatedNotice(user.group_name));

    const loading = await ctx.reply('⌛ Генерирую расписание на сегодня...');
    try {
      const day = getTodayDayName();
      if (day == "ВОСКРЕСЕНЬЕ") return await ctx.api
        .editMessageText(
          ctx.chat.id,
          loading.message_id,
          '❌ Сегодня воскресенье!'
        )
        .catch(() => { });
      const extraParams = user?.table_type === 'new' ? { table: 'new' } : {};
      const buffer = await getTodayImage(user.group_name, extraParams);
      const media = InputMediaBuilder.photo(new InputFile(buffer, 'schedule.png'), {
        caption: `📅 Расписание на *сегодня* — _${day}_\nГруппа: *${user.group_name}*`,
        parse_mode: 'Markdown',
      });

      await ctx.api.editMessageMedia(ctx.chat.id, loading.message_id, media);
    } catch (err) {
      console.error('Ошибка кнопки Сегодня:', err);
      await ctx.api
        .editMessageText(
          ctx.chat.id,
          loading.message_id,
          getScheduleErrorMessage(err)
        )
        .catch(() => { });
    }
    await logView(ctx.from.id, user.group_name, 'today');
  });

  bot.hears('🗓️ Завтра', async (ctx) => {
    const user = await getUser(ctx.from.id);
    if (!user?.course) return ctx.reply('❌ Сначала выберите группу: /start');
    if (isGraduated(user.course)) return ctx.reply(graduatedNotice(user.group_name));

    const loading = await ctx.reply('⌛ Генерирую расписание на завтра...');
    try {
      const todayDay = getTodayDayName();
      if (todayDay == "СУББОТА") return await ctx.api
        .editMessageText(
          ctx.chat.id,
          loading.message_id,
          '❌ Завтра воскресенье!'
        )
        .catch(() => { });
      const todayIndex = daysOfWeek.indexOf(todayDay);
      const tomorrowDay = daysOfWeek[(todayIndex + 1) % 7];
      const extraParams = user?.table_type === 'new' ? { table: 'new' } : {};
      const buffer = await getTomorrowImage(user.group_name, extraParams);
      const media = InputMediaBuilder.photo(new InputFile(buffer, 'schedule.png'), {
        caption: `📅 Расписание на *завтра* — _${tomorrowDay}_\nГруппа: *${user.group_name}*`,
        parse_mode: 'Markdown',
      });

      await ctx.api.editMessageMedia(ctx.chat.id, loading.message_id, media);
    } catch (err) {
      console.error('Ошибка кнопки Завтра:', err);
      await ctx.api
        .editMessageText(
          ctx.chat.id,
          loading.message_id,
          getScheduleErrorMessage(err)
        )
        .catch(() => { });
    }
    await logView(ctx.from.id, user.group_name, 'tomorrow');
  });

  bot.hears('🗓️ Неделя', async (ctx) => {
    const user = await getUser(ctx.from.id);
    if (!user?.course) return ctx.reply('❌ Сначала выберите группу: /start');
    if (isGraduated(user.course)) return ctx.reply(graduatedNotice(user.group_name));

    const loading = await ctx.reply('⌛ Генерирую расписание на неделю...');
    try {
      const extraParams = user?.table_type === 'new' ? { table: 'new' } : {};
      const buffer = await getWeekImage(user.group_name, extraParams);
      const media = InputMediaBuilder.photo(new InputFile(buffer, 'week_schedule.png'), {
        caption: `📅 Расписание на *неделю*\nГруппа: *${user.group_name}*`,
        parse_mode: 'Markdown',
      });

      await ctx.api.editMessageMedia(ctx.chat.id, loading.message_id, media);
    } catch (err) {
      console.error('Ошибка кнопки Неделя:', err);
      await ctx.api
        .editMessageText(
          ctx.chat.id,
          loading.message_id,
          getScheduleErrorMessage(err)
        )
        .catch(() => { });
    }
    await logView(ctx.from.id, user.group_name, 'week');
  });

  bot.hears('👤 Профиль', async (ctx) => {
    const user = await getUser(ctx.from.id);
    if (!user?.course) return ctx.reply('❌ Сначала выберите группу: /start', { reply_markup: mainKeyboard() });

    const label = isGraduated(user.course) ? graduatedLabel(user.group_name) : user.group_name;

    const keyboard = new InlineKeyboard()
      .text('⚙️ Настройки', 'profile_settings').row()
      .text('🔄 Сменить группу', 'profile_restart');

    await ctx.reply(
      `👤 *Ваш профиль*\n\nГруппа: *${label}*\nКурс: *${user.course}*\nВид таблиц: *${user.table_type === 'new' ? 'новый' : 'старый'}*`,
      { parse_mode: 'Markdown', reply_markup: keyboard }
    );
  });

  bot.hears('📊 Инфо', async (ctx) => {
    try {
      const { getStats } = require('../db');
      const { total, byCourse } = await getStats();

      // Фильтруем выпустившихся
      const activeCourses = byCourse.filter(r => !isGraduated(r.course));
      const graduatedCount = byCourse
        .filter(r => isGraduated(r.course))
        .reduce((sum, r) => sum + r.count, 0);
      const activeTotal = total - graduatedCount;

      let statsText = '';
      if (activeCourses.length) {
        statsText = '\n\n*Статистика по курсам:*\n';
        activeCourses.forEach(r => {
          statsText += `• ${r.course}: ${r.count}\n`;
        });
      }

      const message =
        `📊 *Информация о боте*\n` +
        `\n👥 Всего пользователей: *${activeTotal}*` +
        statsText +
        `\n🔗 *Ссылки:*\n` +
        `• [Репозиторий GitHub](https://github.com/Payziii/UnostSchedule)\n` +
        `• [Сайт расписания](https://u.fifty.chat/)\n` +
        `• [Политика использования](https://github.com/Payziii/UnostSchedule/blob/main/TERMS.md)`;

      await ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: mainKeyboard(),
        link_preview_options: { is_disabled: true }
      });
    } catch (err) {
      console.error('Ошибка кнопки Инфо:', err);
      await ctx.reply('❌ Не удалось получить информацию. Попробуйте позже.', { reply_markup: mainKeyboard() });
    }
  });

  bot.on('message', async (ctx) => {
    const userId = ctx.from.id;
    const text = ctx.message.text;

    if (!isAdmin(userId)) return;

    const state = broadcastState.get(userId);
    if (!state) return;

    const isUser = state.stage === 'await_user_id';
    if (isUser || state.stage === 'await_course' || state.stage === 'await_group') {
      const value = text?.trim();
      const id = isUser ? Number(value) : null;

      if (isUser && (!/^\d+$/.test(value || '') || !Number.isSafeInteger(id) || id <= 0)) {
        return ctx.reply('Введите числовой Telegram ID пользователя.');
      }
      if (!value) return ctx.reply('Введите название курса или группы текстом.');

      const isCourse = state.stage === 'await_course';
      const audience = isUser ? 'Пользователь с ID' : isCourse ? 'Курс' : 'Группа';
      const field = isUser ? 'user_id' : isCourse ? 'course' : 'group_name';
      const target = isUser ? id : value;
      state.filter = { [field]: target };

      if (state.notificationType === 'recap') {
        state.filter.activeOnly = true;
        return ctx.reply(...await recapConfirmation(state, `${isUser ? 'пользователь с ID' : audience.toLowerCase()} ${target}`));
      }

      const notifType = state.notificationType === 'mandatory' ? null : state.notificationType;
      const count = await countUsersByFilter(state.filter, notifType);
      if (isUser && !count) {
        return ctx.reply('По этому ID нет получателя для выбранного типа рассылки. Введите другой ID.');
      }
      state.stage = 'confirm_keyboard';

      const keyboard = new InlineKeyboard()
        .text('✅ С клавиатурой', 'bc_keyboard_yes').row()
        .text('❌ Без клавиатуры', 'bc_keyboard_no').row()
        .text('◀️ Назад', 'bc_back_target');

      return ctx.reply(
        `${audience}: *${target}*\nРассылку получат *${count}* пользователей\n\n` +
        `Добавить клавиатуру к рассылке?\n_(Отправит дополнительное сообщение с кнопками быстрого доступа)_`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
    }

    if (state.stage === 'await_text') {
      const notifType = state.notificationType === 'mandatory' ? null : state.notificationType;
      const sendMethod = state.sendMethod || 'copy';
      runBroadcast(bot, userId, ctx.message.message_id, ctx.chat.id, state.filter, notifType, state.withKeyboard || false, sendMethod);
      broadcastState.delete(userId);
    }
  });

};

module.exports = { registerMessages };
