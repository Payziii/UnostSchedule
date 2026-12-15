const { randomUUID } = require('node:crypto');
const { InlineKeyboard, InputFile } = require('grammy');
const { getUsersByFilter, countUsersByFilter } = require('./db');
const { getRecapImage } = require('./api');
const { mainKeyboard, recapKeyboard } = require('./keyboards');

const broadcastState = new Map();

const broadcastTypeKeyboard = () => new InlineKeyboard()
  .text('📢 Рекламная', 'bc_type_promo').row()
  .text('⚙️ Системная', 'bc_type_system').row()
  .text('🔔 Обязательная', 'bc_type_mandatory').row()
  .text('🎁 Рекап', 'bc_type_recap').row()
  .text('Отмена', 'bc_cancel');

async function recapConfirmation(state, audience) {
  const count = await countUsersByFilter(state.filter);
  const keyboard = new InlineKeyboard();
  state.stage = 'confirm_recap';
  state.recapConfirmation = count ? `bc_recap_confirm:${randomUUID()}` : null;

  if (count) keyboard.text('🎁 Отправить рекап', state.recapConfirmation).row();
  keyboard.text('◀️ Назад', 'bc_back_target').row().text('Отмена', 'bc_cancel');

  return [
    `🎁 Рекап\nАудитория: ${audience}\nПолучателей: ${count}`,
    { reply_markup: keyboard },
  ];
}

const sleep = (ms) => new Promise(res => setTimeout(res, ms));

async function deliverBroadcast(bot, adminId, users, methodLabel, send) {
  if (users.length === 0) {
    await bot.api.sendMessage(adminId, '⚠️ Не найдено пользователей для этой выборки.');
    return;
  }

  let success = 0, blocked = 0, errors = 0;

  await bot.api.sendMessage(
    adminId,
    `🚀 Рассылка запущена на *${users.length}* пользователей (${methodLabel})...`,
    { parse_mode: 'Markdown' }
  );

  for (const row of users) {
    try {
      await send(row);
      success++;
    } catch (e) {
      if (e.description && (e.description.includes('blocked') || e.description.includes('kicked'))) {
        blocked++;
      } else {
        console.error(`Ошибка отправки ${row.user_id}:`, e.message);
        errors++;
      }
    }
    await sleep(50);
  }

  await bot.api.sendMessage(
    adminId,
    `🏁 *Рассылка завершена!*\n\n` +
    `✅ Успешно: ${success}\n` +
    `🚫 Блок/Удален: ${blocked}\n` +
    `⚠️ Ошибки: ${errors}\n` +
    `📊 Всего: ${users.length}`,
    { parse_mode: 'Markdown' }
  );
}

const runBroadcast = async (bot, adminId, messageId, chatId, filter, notificationType, withKeyboard = false, sendMethod = 'copy') => {
  const users = await getUsersByFilter(filter, notificationType);
  const methodLabel = sendMethod === 'forward' ? 'пересылкой' : 'копированием';

  await deliverBroadcast(bot, adminId, users, methodLabel, async ({ user_id }) => {
    if (withKeyboard) {
      await bot.api.sendMessage(
        user_id,
        'undefined/undefined',
        { reply_markup: mainKeyboard() }
      );
      await sleep(100);
    }

    if (sendMethod === 'forward') {
      await bot.api.forwardMessage(user_id, chatId, messageId);
    } else {
      await bot.api.copyMessage(user_id, chatId, messageId);
    }
  });
};

async function runRecapBroadcast(bot, adminId, filter) {
  const users = await getUsersByFilter(filter);
  const photos = new Map();

  await deliverBroadcast(bot, adminId, users, 'рекап', async ({ user_id, course, group_name }) => {
    const key = `${course}:${group_name}`;
    if (!photos.has(key)) photos.set(key, getRecapImage(course, group_name, 1));

    const photo = await photos.get(key);
    const sent = await bot.api.sendPhoto(
      user_id,
      Buffer.isBuffer(photo) ? new InputFile(photo, 'recap_1.png') : photo,
      { reply_markup: recapKeyboard(course, group_name, 1) }
    );
    photos.set(key, sent.photo.at(-1).file_id);
  });
}

module.exports = { broadcastState, broadcastTypeKeyboard, recapConfirmation, runBroadcast, runRecapBroadcast };
