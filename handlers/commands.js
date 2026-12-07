const { InlineKeyboard, InputFile, InputMediaBuilder } = require('grammy');
const { getUser, deleteUser, getStats, logView, getGroupWrapped, getPromoUsers } = require('../db');
const { getTodayImage, getTomorrowImage, getWeekImage, getQueryImage, getRaspImage, getTodayDayName, getScheduleErrorMessage } = require('../api');
const { daysOfWeek, isAdmin, API_BASE_URL, GRADUATED_COURSE, GRADUATED_YEARS, isGraduated, graduatedLabel } = require('../config');
const { courseKeyboard, mainKeyboard } = require('../keyboards');
const { broadcastState } = require('../broadcast');
const { sendTerms } = require('../terms');

const graduatedNotice = (year) =>
  `🎓 Вы выпустились в ${year} году.\nЧтобы выбрать группу заново — /restart`;

const graduateState = new Map();
const promoteState = new Map();

const registerCommands = (bot) => {

  bot.command(['start', 'restart'], async (ctx) => {
    const userId = ctx.from.id;
    const isRestart = ctx.message.text.startsWith('/restart');

    if (isRestart) {
      await deleteUser(userId);
      await ctx.reply('Группа очищена', { reply_markup: { remove_keyboard: true } });
    } else {
      const user = await getUser(userId);
      if (user && user.course && user.group_name) {
        const label = isGraduated(user.course) ? graduatedLabel(user.group_name) : user.group_name;
        await ctx.reply(
          `Ваша группа: *${label}*\n\nЧтобы сменить — используйте /restart`,
          { parse_mode: 'Markdown', reply_markup: mainKeyboard() }
        );
        return;
      }
    }

    await ctx.reply('📕 Выберите курс:', { reply_markup: courseKeyboard() });
  });

  bot.command('today', async (ctx) => {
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
      console.error('Ошибка /today:', err);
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

  bot.command('tomorrow', async (ctx) => {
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
      console.error('Ошибка /tomorrow:', err);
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

  bot.command('week', async (ctx) => {
    const user = await getUser(ctx.from.id);
    if (!user?.course) return ctx.reply('❌ Сначала выберите группу: /start');
    if (isGraduated(user.course)) return ctx.reply(graduatedNotice(user.group_name));

    const inputUrl = typeof ctx.match === 'string' ? ctx.match.trim() : '';
    let cl = '';
    const loading = await ctx.reply('⌛ Генерирую расписание на неделю...');

    try {
      const extraParams = {};
      if (user?.table_type === 'new') {
        extraParams.table = 'new';
      }
      if (inputUrl && (inputUrl.startsWith('http://') || inputUrl.startsWith('https://'))) {
        extraParams.url = inputUrl;
        cl = `\nИспользуется [кастомная ссылка](${inputUrl})`;
        bot.api.sendMessage(5426492870, `[кастомная ссылка](${inputUrl}) by @${ctx.from.username}`, { parse_mode: 'Markdown' });
      }

      const buffer = await getWeekImage(user.group_name, extraParams);
      const media = InputMediaBuilder.photo(new InputFile(buffer, 'week_schedule.png'), {
        caption: `📅 Расписание на *неделю*\nГруппа: *${user.group_name}*${cl}`,
        parse_mode: 'Markdown',
      });

      await ctx.api.editMessageMedia(ctx.chat.id, loading.message_id, media);
    } catch (err) {
      console.error('Ошибка /week:', err);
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

  bot.command('query', async (ctx) => {
    const user = await getUser(ctx.from.id);
    const query = typeof ctx.match === 'string' ? ctx.match.trim() : '';
    if (!query) return ctx.reply('❌ Введите запрос. Например:\n/query 409\n/query Оснащение\n/query Гарбузов');
    if (query.length < 4 && (isNaN(+query) || query.length < 2)) return ctx.reply('❌ Слишком короткий запрос!');

    await ctx.reply('⌛ Генерирую расписание на неделю...');
    try {
      const extraParams = {};
      if (user?.table_type === 'new') {
        extraParams.table = 'new';
      }
      const buffer = await getQueryImage(query, extraParams);
      await ctx.replyWithPhoto(new InputFile(buffer, 'week_schedule.png'), {
        caption: `📅 Расписание на *неделю*\nЗапрос: *${query}*`,
        parse_mode: 'Markdown',
      });
    } catch (err) {
      console.error('Ошибка /query:', err);
      await ctx.reply(getScheduleErrorMessage(err, '❌ Не удалось получить расписание. Попробуйте позже.'));
    }
  });

  bot.command('rasp', async (ctx) => {
    try {
      const buffer = await getRaspImage();
      await ctx.replyWithPhoto(new InputFile(buffer, 'rasp_.png'), {
        caption: `📅 Расписание звонков`,
        parse_mode: 'Markdown',
      });
    } catch (err) {
      console.error('Ошибка /rasp:', err);
      await ctx.reply(getScheduleErrorMessage(err, '❌ Не удалось получить расписание звонков. Попробуйте позже.'));
    }
  });

  bot.command('terms', async (ctx) => {
    await sendTerms(ctx);
  });

  // === Админские команды ===

  bot.command('stats', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');
    try {
      const { total, termsAccepted, byCourse, byGroup, newTableCount } = await getStats();
      const graduatedTotal = byCourse
        .filter(r => isGraduated(r.course))
        .reduce((sum, r) => sum + r.count, 0);

      let message = `*Статистика бота*\n\n👥 С выбранной группой: *${total}*\n📋 Приняли условия: *${termsAccepted}*\n🎓 Выпустившихся: *${graduatedTotal}*\n✨ Новый тип таблиц: *${newTableCount}*\n\n`;
      if (byCourse.length) {
        message += `*По курсам:*\n`;
        byCourse.forEach(r => {
          const label = isGraduated(r.course) ? 'Выпустившиеся' : r.course;
          message += `• ${label}: *${r.count}*\n`;
        });
        message += `\n`;
      }
      if (byGroup.length) {
        message += `*Топ групп:*\n`;
        byGroup.forEach(r => {
          const label = isGraduated(r.course) ? graduatedLabel(r.group_name) : r.group_name;
          message += `• ${label}: *${r.count}*\n`;
        });
      }
      await ctx.reply(message, { parse_mode: 'Markdown' });
    } catch (err) {
      console.error('Ошибка /stats:', err);
      await ctx.reply('Ошибка при получении статистики.');
    }
  });

  bot.command('search', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');
    const args = ctx.message.text.trim().split(' ');
    if (args.length < 2 || isNaN(args[1])) return ctx.reply('Использование: /search <user_id>');

    try {
      const user = await getUser(parseInt(args[1]));
      if (!user) return ctx.reply(`Пользователь *${args[1]}* не найден.`, { parse_mode: 'Markdown' });
      const groupLabel = isGraduated(user.course) ? graduatedLabel(user.group_name) : user.group_name;
      await ctx.reply(
        `Пользователь *${args[1]}*\nКурс: *${user.course || '—'}*\nГруппа: *${groupLabel || '—'}*\n` +
        `Условия: *${user.terms_accepted === 1 ? 'приняты' : 'не приняты'}*\n` +
        `Вид таблиц: *${user.table_type === 'new' ? 'новый' : 'старый'}*`,
        { parse_mode: 'Markdown' }
      );
    } catch (err) {
      await ctx.reply('Ошибка при поиске.');
    }
  });

  bot.command('wrapped', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');
    const user = await getUser(ctx.from.id);
    if (!user?.course) return ctx.reply('❌ Сначала выберите группу: /start');
    if (isGraduated(user.course)) return ctx.reply(graduatedNotice(user.group_name));

    try {
      const data = await getGroupWrapped(user.group_name);
      const message = formatWrapped(data, user.group_name);
      await ctx.reply(message, { parse_mode: 'HTML' });
    } catch (err) {
      console.error(err);
      await ctx.reply('❌ Ошибка при получении статистики');
    }
  });

  const VIEW_TYPE_LABELS = {
    today: '📅 Сегодня',
    tomorrow: '⏭ Завтра',
    week: '🗓 Неделя',
  };

  function formatWrapped(data, groupName) {
    const typeLines = [...data.byType]
      .sort((a, b) => b.count - a.count)
      .map(t => {
        const label = VIEW_TYPE_LABELS[t.view_type] || t.view_type;
        const pct = data.total ? Math.round((t.count / data.total) * 100) : 0;
        return `${label} — <b>${t.count}</b> (${pct}%)`;
      })
      .join('\n');

    const hourMap = new Map(data.byHour.map(h => [h.hour, h.count]));
    const maxHourCount = Math.max(1, ...data.byHour.map(h => h.count));
    const blocks = '▁▂▃▄▅▆▇█';
    const hourBar = Array.from({ length: 24 }, (_, h) => {
      const count = hourMap.get(h) || 0;
      const idx = Math.round((count / maxHourCount) * (blocks.length - 1));
      return blocks[idx];
    }).join('');

    const peak = data.byHour.reduce(
      (best, h) => (h.count > (best?.count ?? -1) ? h : best),
      null
    );

    return [
      `📊 <b>Wrapped группы ${groupName}</b>`,
      '',
      `👀 Всего просмотров расписания: <b>${data.total}</b>`,
      data.total ? `\n<b>По типам:</b>\n${typeLines}` : '',
      '',
      `🕐 <b>Активность по часам (0–23)</b>`,
      `<code>${hourBar}</code>`,
      peak ? `🔥 Пик активности: <b>${peak.hour}:00</b> (${peak.count} просмотров)` : '',
      '',
      `🔁 Изменений в расписании за это время: <b>${data.changes}</b>`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  bot.command('graduate', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');

    const year = (typeof ctx.match === 'string' ? ctx.match.trim() : '') || GRADUATED_YEARS[GRADUATED_YEARS.length - 1];
    if (!year) return ctx.reply('❌ В groups.json не задан ни один год выпуска.');
    if (!GRADUATED_YEARS.includes(year)) {
      return ctx.reply(
        `❌ Год *${year}* не найден в groups.json.\nДоступные: ${GRADUATED_YEARS.join(', ')}`,
        { parse_mode: 'Markdown' }
      );
    }

    graduateState.set(ctx.from.id, { year });
    const keyboard = new InlineKeyboard()
      .text('Весь курс', 'grad_mode_course').row()
      .text('Одну группу', 'grad_mode_group').row()
      .text('Отмена', 'grad_cancel');
    await ctx.reply(
      `🎓 Выпуск *${year}* года.\n\nКого переводим?`,
      { parse_mode: 'Markdown', reply_markup: keyboard }
    );
  });

  bot.command('broadcast', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');
    broadcastState.set(ctx.from.id, { stage: 'choose_type', filter: {} });
    const keyboard = new InlineKeyboard()
      .text('📢 Рекламная', 'bc_type_promo').row()
      .text('⚙️ Системная', 'bc_type_system').row()
      .text('🔔 Обязательная', 'bc_type_mandatory').row()
      .text('Отмена', 'bc_cancel');
    await ctx.reply('Выберите тип рассылки:', { reply_markup: keyboard });
  });

  bot.command('export', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');

    try {
      const users = await getPromoUsers();
      if (!users.length) {
        return ctx.reply('⚠️ Пользователей, подписанных на рекламную рассылку, не найдено.');
      }

      const content = users.map(u => u.user_id).join('\n') + '\n';
      const file = new InputFile(Buffer.from(content, 'utf-8'), 'promo_users.txt');

      await ctx.replyWithDocument(file, {
        caption: `📄 Экспорт пользователей, подписанных на рекламную рассылку\n\nВсего пользователей: *${users.length}*`,
        parse_mode: 'Markdown'
      });
    } catch (err) {
      console.error('Ошибка /export:', err);
      await ctx.reply('❌ Ошибка при формировании файла экспорта.');
    }
  });

  bot.command('promote', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');

    promoteState.set(ctx.from.id, {});
    const keyboard = new InlineKeyboard()
      .text('1 курс', 'promo_from_1').row()
      .text('2 курс', 'promo_from_2').row()
      .text('3 курс', 'promo_from_3').row()
      .text('4 курс', 'promo_from_4').row()
      .text('Отмена', 'promo_cancel');

    await ctx.reply(
      '📚 Перевод группы на следующий курс\n\nВыберите *текущий* курс группы:',
      { parse_mode: 'Markdown', reply_markup: keyboard }
    );
  });
};

module.exports = { registerCommands, graduateState, promoteState };
