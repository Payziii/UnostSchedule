const { InputFile, InputMediaBuilder } = require('grammy');
const { getUser } = require('../db');
const { getRecapImage } = require('../api');
const { isAdmin, isGraduated } = require('../config');

const { RECAP_IMAGE_COUNT, recapPhotoOptions } = require('../keyboards');

function registerRecap(bot) {
  bot.command(['recap', 'wrapped'], async (ctx) => {
    if (!isAdmin(ctx.from.id)) return ctx.reply('❌ Доступ запрещён.');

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
      await ctx.replyWithPhoto(new InputFile(image, 'recap_1.png'), recapPhotoOptions(course, group, 1));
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
      const { reply_markup, ...captionOptions } = recapPhotoOptions(course, group, page);
      const media = InputMediaBuilder.photo(new InputFile(image, `recap_${page}.png`), captionOptions);
      await ctx.editMessageMedia(media, { reply_markup });
    } catch (err) {
      console.error('Ошибка при перелистывании рекапа:', err);
      return ctx.answerCallbackQuery('Не удалось загрузить картинку. Попробуйте ещё раз.');
    }

    return ctx.answerCallbackQuery();
  });
}

module.exports = { registerRecap };
