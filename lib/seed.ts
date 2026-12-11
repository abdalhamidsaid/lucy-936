import { normalizeProject, type Board, type Project } from './types';
import { seedMemories } from './memory-seed';
import { seedDrive, seedDriveRefreshedAt, seedFolders } from './drive-seed';
import { DEFAULT_OWNER } from './board-config';

/**
 * اللوحة بتبدأ فاضية. المشروع الوحيد اللي بيجي مع التمبلت هو مثال صغير
 * بيوريك شكل المشروع/الخطوة/التاسك — امسحه وابني مشاريعك.
 */
function rawProjects(owner: string): any[] {
  return [
    {
      id: 'welcome',
      kind: 'active',
      name: 'ابدأ من هنا',
      goal: 'مشروع مثال — امسحه وحط مشاريعك الحقيقية',
      owner: 'لوسي',
      status: 'in_progress',
      note: 'ده مشروع تجريبي بيوريك الشكل بس. مفيش فيه أي بيانات حقيقية.',
      steps: [
        {
          id: 'st-example',
          name: 'خطوة مثال',
          status: 'in_progress',
          owner: 'لوسي',
          note: 'كل خطوة جواها تاسكات، وكل تاسك ليه مسؤول وتاريخ.',
          tasks: [
            { id: 't-example-1', title: 'تاسك شغال عليه لوسي', status: 'in_progress', owner: 'لوسي' },
            { id: 't-example-2', title: 'تاسك مستني منك انت', status: 'waiting', owner },
            { id: 't-example-3', title: 'تاسك خلص', status: 'done', owner: 'لوسي' },
          ],
        },
      ],
    },
  ];
}

export function seedProjects(owner: string = DEFAULT_OWNER): Project[] {
  const projects = rawProjects(owner).map((p) => {
    const proj = normalizeProject(p);
    if (seedDrive[proj.id]) {
      proj.files = JSON.parse(JSON.stringify(seedDrive[proj.id]));
      proj.filesRefreshedAt = seedDriveRefreshedAt;
    }
    if (seedFolders[proj.id]) proj.driveFolderId = seedFolders[proj.id];
    return proj;
  });
  return projects;
}

export function freshSeed(owner: string = DEFAULT_OWNER): Board {
  return {
    version: 4,
    updatedAt: new Date().toISOString(),
    projects: JSON.parse(JSON.stringify(seedProjects(owner))),
    memories: JSON.parse(JSON.stringify(seedMemories)),
    settings: { hiddenKinds: [] },
  };
}
