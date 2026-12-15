const { InlineKeyboard, InputFile, InputMediaBuilder } = require('grammy');
const { getUser } = require('../db');
const { getRecapImage } = require('../api');
const { isGraduated } = require('../config');

const RECAP_IMAGE_COUNT = 8;

function recapKeyboard(course, group, page) {
  const keyboard = new InlineKeyboard();
  const prefix = `recap:${course}:${group}:`;

  if (page > 1) keyboard.text('Назад', `${prefix}${page - 1}`);
  if (page < RECAP_IMAGE_COUNT) keyboard.text('Далее', `${prefix}${page + 1}`);

  return keyboard;
}

function registerRecap(bot) {
  bot.command(['recap', 'wrapped'], async (ctx) => {
    const user = await getUser(ctx.from.id);
    if (!user?.course || !user.group_name) {
      return ctx.reply('❌ Сначала выберите группу: /start');
    }

    const { course, group_name: group } = user;
    if (isGraduated(course)) {
      return ctx.reply(`🎓 Вы выпустились в ${group} году.\nЧтобы выбрать группу заново — /restart`);
    }

    try {
      const image = await getRecapImage(course, group, 1);
      await ctx.replyWithPhoto(new InputFile(image, 'recap_1.png'), {
        reply_markup: recapKeyboard(course, group, 1),
      });
    } catch (err) {
      console.error('Ошибка при открытии рекапа:', err);
      await ctx.reply('❌ Не удалось загрузить рекап вашей группы.');
    }
  });

  bot.callbackQuery(/^recap:(\d+):([^:]+):(\d+)$/, async (ctx) => {
    const [, course, group, target] = ctx.match;
    const page = Number(target);
    if (page < 1 || page > RECAP_IMAGE_COUNT) return ctx.answerCallbackQuery();

    try {
      const image = await getRecapImage(course, group, page);
      const media = InputMediaBuilder.photo(new InputFile(image, `recap_${page}.png`));
      await ctx.editMessageMedia(media, {
        reply_markup: recapKeyboard(course, group, page),
      });
    } catch (err) {
      console.error('Ошибка при перелистывании рекапа:', err);
      return ctx.answerCallbackQuery('Не удалось загрузить картинку. Попробуйте ещё раз.');
    }

    return ctx.answerCallbackQuery();
  });
}

module.exports = { registerRecap };
