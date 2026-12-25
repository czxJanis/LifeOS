import { writeJSON } from './write-json.js';
import express from 'express';
import { createExercise, createWorkout, deleteExercise, deleteWorkout, editExercise, editWorkout, fitnessOverview, updateFitnessDefaults, updateFitnessGoal } from '../services/fitness.js';

const router = express.Router();

// ---------- 健身 ----------
router.get('/fitness', (req, res) => res.json(fitnessOverview()));
router.put('/fitness/defaults', writeJSON(req => updateFitnessDefaults(req.body)));
router.put('/fitness/goal', writeJSON(req => updateFitnessGoal(req.body)));
router.post('/fitness/exercises', writeJSON(req => createExercise(req.body)));
router.patch('/fitness/exercises/:id', writeJSON(req => editExercise(req.params.id, req.body)));
router.delete('/fitness/exercises/:id', writeJSON(req => ({ ok: deleteExercise(req.params.id) })));
router.post('/fitness/workouts', writeJSON(req => createWorkout(req.body)));
router.patch('/fitness/workouts/:id', writeJSON(req => editWorkout(req.params.id, req.body)));
router.delete('/fitness/workouts/:id', writeJSON(req => ({ ok: deleteWorkout(req.params.id) })));

export default router;
