import { db } from '../db';
import { mergeRequestsTable, projectsTable } from '../db/schema';
import { type CreateMergeRequestInput, type MergeRequest } from '../schema';
import { eq } from 'drizzle-orm';

export async function createMergeRequest(input: CreateMergeRequestInput): Promise<MergeRequest> {
  try {
    // 1. Validate that the project exists
    const project = await db.select()
      .from(projectsTable)
      .where(eq(projectsTable.id, input.project_id))
      .execute();

    if (project.length === 0) {
      throw new Error(`Project with id ${input.project_id} not found`);
    }

    // 2. Check if MR with gitlab_mr_id already exists for this project
    const existingMR = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.gitlab_mr_id, input.gitlab_mr_id))
      .execute();

    if (existingMR.length > 0) {
      throw new Error(`Merge request with gitlab_mr_id ${input.gitlab_mr_id} already exists`);
    }

    // 3. Create new merge request record
    const result = await db.insert(mergeRequestsTable)
      .values({
        project_id: input.project_id,
        gitlab_mr_id: input.gitlab_mr_id,
        gitlab_mr_iid: input.gitlab_mr_iid,
        title: input.title,
        description: input.description,
        source_branch: input.source_branch,
        target_branch: input.target_branch,
        author_name: input.author_name,
        author_username: input.author_username,
        web_url: input.web_url
      })
      .returning()
      .execute();

    // 4. Return the created merge request
    return result[0];
  } catch (error) {
    console.error('Merge request creation failed:', error);
    throw error;
  }
}