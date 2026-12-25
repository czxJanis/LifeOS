import { writeJSON } from './write-json.js';
import { careerReviewState, reappraiseCareer } from '../services/career-review.js';
import express from 'express';
import { getDb } from '../store.js';
import { careerOverview, createCareerChallenge, createEducation, createExperience, createGoal, deleteCareerChallenge, deleteEducation, deleteExperience, deleteGoal, editCareerChallenge, editEducation, editExperience, editGoal, reanalyzeGoal, setCareerAvatar, updateCareerProfile } from '../services/career.js';
import { removeResume, replaceResume } from '../services/career-resume.js';
import { buildResumeDocx } from '../lib/docx.js';
import { CAREER_DIR, writeAvatar, avatarResponse, decodeFile, sendStoredFile } from '../lib/uploads.js';

const router = express.Router();

// ---------- 职业 ----------
router.get('/career/review', (req, res) => res.json(careerReviewState()));
router.post('/career/review', async (req, res) => res.json(await reappraiseCareer()));

router.get('/career', (req, res) => res.json(careerOverview()));
router.put('/career/profile', writeJSON(req => updateCareerProfile(req.body)));
router.post('/career/experiences', writeJSON(req => createExperience(req.body)));
router.patch('/career/experiences/:id', writeJSON(req => editExperience(req.params.id, req.body)));
router.delete('/career/experiences/:id', writeJSON(req => ({ ok: deleteExperience(req.params.id) })));
router.post('/career/education', writeJSON(req => createEducation(req.body)));
router.patch('/career/education/:id', writeJSON(req => editEducation(req.params.id, req.body)));
router.delete('/career/education/:id', writeJSON(req => ({ ok: deleteEducation(req.params.id) })));
router.post('/career/goals', writeJSON(req => createGoal(req.body)));
router.patch('/career/goals/:id', writeJSON(req => editGoal(req.params.id, req.body)));
router.delete('/career/goals/:id', writeJSON(req => ({ ok: deleteGoal(req.params.id) })));
router.post('/career/goals/:id/analyze', writeJSON(req => reanalyzeGoal(req.params.id)));
router.post('/career/challenges', writeJSON(req => createCareerChallenge(req.body)));
router.patch('/career/challenges/:id', writeJSON(req => editCareerChallenge(req.params.id, req.body)));
router.delete('/career/challenges/:id', writeJSON(req => ({ ok: deleteCareerChallenge(req.params.id) })));

router.post('/career/resume', (req, res) => {
  const { buf, ext } = decodeFile(req.body?.dataUrl, { max: 10 * 1024 * 1024, allow: ['docx', 'pdf', 'doc'] });
  const name = replaceResume(buf, ext, req.body?.name);
  res.json({ ok: true, name });
});
router.get('/career/resume', (req, res) => {
  const profile = getDb().careerProfile || {};
  if (!profile.resumeFile) return res.status(404).json({ error: '还没有上传简历' });
  sendStoredFile(res, profile.resumeFile, profile.resumeName || '简历.docx');
});
router.delete('/career/resume', (req, res) => {
  removeResume();
  res.json({ ok: true });
});
router.get('/career/avatar', (req, res) => avatarResponse(CAREER_DIR, getDb().careerProfile?.avatarFile || null, res));
function changeCareerAvatar(dataUrl) {
  writeAvatar(CAREER_DIR, 'avatar', getDb().careerProfile?.avatarFile, dataUrl, setCareerAvatar);
}

router.post('/career/avatar', (req, res) => {
  changeCareerAvatar(req.body?.dataUrl ?? '');
  res.json({ ok: true });
});
router.delete('/career/avatar', (req, res) => {
  changeCareerAvatar(null);
  res.json({ ok: true });
});
router.get('/career/export.docx', (req, res) => {
  const data = careerOverview();
  const buf = buildResumeDocx(data);
  const name = `${data.profile.name || '简历'}-简历.docx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send(buf);
});

export default router;
