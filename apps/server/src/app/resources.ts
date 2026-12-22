// SPDX-License-Identifier: GPL-3.0-or-later
// Danh mục bếp, đội phục vụ, xe dùng để phân công cho tiệc (BR-11).
import type { z } from 'zod';
import type { ResourceDto, ResourceInput } from '@ca/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';

export const resourceDto = (r: Row): ResourceDto => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  capacity: r.capacity,
  costPerEvent: r.cost_per_event,
  phone: r.phone,
  note: r.note,
  active: !!r.active,
});

export function listResources(ctx: AppContext): ResourceDto[] {
  return ctx.db.all<Row>("SELECT * FROM resources ORDER BY active DESC, CASE kind WHEN 'kitchen' THEN 0 WHEN 'crew' THEN 1 ELSE 2 END, name COLLATE NOCASE").map(resourceDto);
}

export function saveResource(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof ResourceInput>): ResourceDto {
  requirePerm(actor, 'resource.manage');
  const now = ctx.now();
  const rid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run(
        'UPDATE resources SET kind=?, name=?, capacity=?, cost_per_event=?, phone=?, note=?, active=?, updated_at=? WHERE id=?',
        i.kind,
        i.name,
        i.capacity,
        i.costPerEvent,
        i.phone,
        i.note,
        i.active,
        now,
        id,
      );
      if (!r.changes) throw notFound('Nguồn lực');
    } else {
      ctx.db.run(
        'INSERT INTO resources(id, kind, name, capacity, cost_per_event, phone, note, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        rid,
        i.kind,
        i.name,
        i.capacity,
        i.costPerEvent,
        i.phone,
        i.note,
        i.active,
        now,
        now,
      );
    }
    ctx.audit(actor, id ? 'resource.update' : 'resource.create', 'resource', rid, { name: i.name, kind: i.kind });
  });
  ctx.notify('resources');
  return resourceDto(ctx.db.get<Row>('SELECT * FROM resources WHERE id = ?', rid)!);
}
