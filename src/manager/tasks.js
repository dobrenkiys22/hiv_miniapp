import { db } from '../services/firebase.js';
import { state } from '../core/state.js';
import { taskBoard } from '../modules/achievements/tasks.js';

export function setupTasks(){
  const form=document.getElementById('mgr-task-form');
  form.elements.deadline.min=new Date(Date.now()+10800000).toISOString().slice(0,10);
  form.onsubmit=e=>{e.preventDefault();assignTask();};
}

export async function assignTask(){
  const form=document.getElementById('mgr-task-form');
  const status=document.getElementById('mgr-task-status');
  const button=form.querySelector('button');
  if(button.disabled||!form.reportValidity())return;
  const data=Object.fromEntries(new FormData(form));
  if(!data.title.trim()){status.textContent='Укажи название задачи';return;}
  button.disabled=true;
  status.textContent='Сохраняем…';
  try{
    await db.task({...data,action:'assignTask'});
    form.reset();
    form.closest('details').open=false;
    status.textContent='Задача назначена · '+data.title;
    document.getElementById('tab-mgr-tasks').scrollTop=0;
    taskBoard(document.getElementById('mgr-tasks-list'),db.tasks,true,'active');
  }catch(e){
    status.textContent=e.message==='conflict'?'Проверь срок и список задач. Возможно, такая задача уже есть.':'Не удалось назначить задачу. Проверь соединение и список задач.';
    status.scrollIntoView({block:'nearest'});
  }finally{button.disabled=false;}
}

export function renderMgrTasksTab(){
  if(!state.currentManager)return;
  taskBoard(document.getElementById('mgr-tasks-list'),db.tasks||[],true);
}
