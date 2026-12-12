'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { error } = require('./schedule-fields');

function scheduleContext({projectId, version, taskId, referenceDirs = []}, projects) {
  const project = projectId ? projects.list().find(item => item.id === projectId) : null;
  const task = taskId && project?.tasks?.find(row => row.id === taskId && row.version === version);
  if (projectId && (!project?.versions?.some(row => row.number === version) || (taskId && !task)))
    throw error('TARGET_MISSING', '프로젝트의 버전과 작업을 다시 선택하세요.');
  if (projectId && !fs.statSync(project.cwd || '', {throwIfNoEntry:false})?.isDirectory())
    throw error('TARGET_MISSING', '프로젝트 폴더를 확인하세요.');
  const taskText = task ? `[Project: ${project.name} v${version} / Task: ${task.title || task.id}]\n${task.prompt || ''}`.trim() : '';
  const validRefs = referenceDirs.map((dir,index) => {
    try { if (fs.statSync(dir).isDirectory()) return path.resolve(dir); } catch {}
    throw error('TARGET_MISSING', `참조 폴더 ${index+1} · 경로와 읽기 권한을 확인하세요.`);
  });
  return {project, taskText, validRefs};
}

module.exports = {scheduleContext};
