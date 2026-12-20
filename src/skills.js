// Advisor skills: short playbooks, completed by the brand's own answers.
import theTasting from '../skills/the-tasting/SKILL.md';
import sizing from '../skills/sizing/SKILL.md';
import gifting from '../skills/gifting/SKILL.md';
import occasions from '../skills/occasions/SKILL.md';
import materials from '../skills/materials-and-care/SKILL.md';
import recovery from '../skills/recovery/SKILL.md';
import courtesy from '../skills/courtesy/SKILL.md';

export { pickSkills } from './skill-routes.js';

const SKILLS = {
  courtesy,
  'the-tasting': theTasting,
  sizing,
  gifting,
  occasions,
  'materials-and-care': materials,
  recovery,
};

const strip = (md) => md.replace(/^---[\s\S]*?---\s*/, '').replace(/## Brand interview questions[\s\S]*$/, '').trim();

export function skillBlock(names, interview = {}) {
  return names
    .map((n) => {
      const answers = Object.entries(interview[n] || {})
        .map(([q, a]) => `- ${q} ${a ? a : '(not answered yet: say you do not know)'}`)
        .join('\n');
      return `### Skill: ${n}\n${strip(SKILLS[n])}${answers ? `\n\nThis brand's answers:\n${answers}` : ''}`;
    })
    .join('\n\n');
}

export const SKILL_NAMES = Object.keys(SKILLS);
