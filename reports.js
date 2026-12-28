import { Router } from 'express';

export function reportRoutes(db) {
  const router = Router();

  // O mês considera o prazo da tarefa; sem prazo, usa a data de criação.
  router.get('/', async (req, res) => {
    const month = String(req.query.month ?? '');
    if (month && !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) {
      return res.status(400).json({ error: 'Mês inválido.' });
    }
    const rows = await db.asUser(req.user.id, (q) =>
      q(`SELECT priority, status, count(*)::int AS total,
           count(*) FILTER (WHERE status <> 'concluida'
             AND due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date)::int AS overdue
         FROM tasks
         WHERE $1::text = '' OR to_char(
           COALESCE(due_date, (created_at AT TIME ZONE 'America/Sao_Paulo')::date), 'YYYY-MM') = $1::text
         GROUP BY priority, status`, [month]),
    );

    const report = {
      total: 0, done: 0, overdue: 0, completion: 0,
      byStatus: { pendente: 0, andamento: 0, concluida: 0 },
      byPriority: { alta: 0, media: 0, baixa: 0 },
    };
    for (const r of rows) {
      report.total += r.total;
      report.overdue += r.overdue;
      report.byStatus[r.status] += r.total;
      report.byPriority[r.priority] += r.total;
    }
    report.done = report.byStatus.concluida;
    report.completion = report.total ? Math.round((report.done / report.total) * 100) : 0;
    res.json(report);
  });

  return router;
}
