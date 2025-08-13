import { db } from '../db';
import { projectsTable } from '../db/schema';
import { type CreateProjectInput, type Project } from '../schema';
import { eq } from 'drizzle-orm';

export const createProject = async (input: CreateProjectInput): Promise<Project> => {
  try {
    // Check if project with gitlab_project_id already exists
    const existingProjects = await db.select()
      .from(projectsTable)
      .where(eq(projectsTable.gitlab_project_id, input.gitlab_project_id))
      .execute();

    if (existingProjects.length > 0) {
      throw new Error(`Project with GitLab project ID ${input.gitlab_project_id} already exists`);
    }

    // Create new project record
    const result = await db.insert(projectsTable)
      .values({
        gitlab_project_id: input.gitlab_project_id,
        name: input.name,
        web_url: input.web_url
      })
      .returning()
      .execute();

    // Return the created project
    return result[0];
  } catch (error) {
    console.error('Project creation failed:', error);
    throw error;
  }
};