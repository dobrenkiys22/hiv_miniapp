import {createHash} from 'node:crypto';
export function taskId(row){
  return row.id||createHash('sha256').update(JSON.stringify([row.title,row.givenAt,row.assignedAt,row.deadline])).digest('hex');
}
