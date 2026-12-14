const fs = require('fs');
const path = require('path');
const { db, getGroupWrapped } = require('./db');

const dbAll = (q, p = []) => new Promise((resolve, reject) => {
  db.all(q, p, (err, rows) => (err ? reject(err) : resolve(rows)));
});

async function main() {
  // Получаем все уникальные пары "курс / группа", которые реально есть у пользователей
  const pairs = await dbAll(
    `SELECT course, group_name, COUNT(*) as user_count
     FROM users
     WHERE group_name IS NOT NULL AND course IS NOT NULL
     GROUP BY course, group_name
     ORDER BY course, group_name`
  );

  const wrapped = {};

  for (const { course, group_name, user_count } of pairs) {
    const courseKey = `${course} курс`;
    if (!wrapped[courseKey]) wrapped[courseKey] = {};

    console.log(`Считаю статистику для ${courseKey} / ${group_name} (${user_count} польз.)...`);

    try {
      const stats = await getGroupWrapped(group_name);
      wrapped[courseKey][group_name] = {
        usersCount: user_count,
        ...stats,
      };
    } catch (err) {
      console.error(`Не удалось получить статистику для группы ${group_name}:`, err.message);
      wrapped[courseKey][group_name] = { usersCount: user_count, error: err.message };
    }
  }

  const outPath = path.join(__dirname, 'wrapped.json');
  fs.writeFileSync(outPath, JSON.stringify(wrapped, null, 2), 'utf8');
  console.log(`\nГотово! Данные сохранены в ${outPath}`);

  db.close();
}

main().catch((err) => {
  console.error('Ошибка при генерации wrapped.json:', err);
  process.exit(1);
});
