import { db } from '../db';
import { projectsTable } from '../db/schema';
import { type Project } from '../schema';

export async function getProjects(): Promise<Project[]> {
  try {
    // Query all projects from the database
    const results = await db.select()
      .from(projectsTable)
      .execute();

    // Return the projects (no numeric conversions needed for this table)
    return results;
  } catch (error) {
    console.error('Failed to fetch projects:', error);
    throw error;
  }
}