import { db } from '../db';
import { codeReviewSessionsTable, mergeRequestsTable } from '../db/schema';
import { type CreateCodeReviewSessionInput, type CodeReviewSession } from '../schema';
import { eq } from 'drizzle-orm';

export async function createReviewSession(input: CreateCodeReviewSessionInput): Promise<CodeReviewSession> {
  try {
    // 1. Validate that the merge request exists
    const mergeRequest = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.id, input.merge_request_id))
      .limit(1)
      .execute();

    if (mergeRequest.length === 0) {
      throw new Error(`Merge request with ID ${input.merge_request_id} not found`);
    }

    // 2. Check if there's already an active review session for this MR
    const existingSessions = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.merge_request_id, input.merge_request_id))
      .execute();

    const activeSession = existingSessions.find(session => 
      session.status === 'pending' || session.status === 'in_progress'
    );

    if (activeSession) {
      throw new Error(`Active review session already exists for merge request ${input.merge_request_id}`);
    }

    // 3. Create new review session record with 'pending' status
    const result = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: input.merge_request_id,
        status: 'pending'
        // started_at, created_at, updated_at will be set by database defaults
      })
      .returning()
      .execute();

    const reviewSession = result[0];

    // 4. Queue/trigger the AI code review process
    // TODO: This would be where we trigger the AI review process
    // For now, we just log that the session was created
    console.log(`Created review session ${reviewSession.id} for merge request ${input.merge_request_id}`);

    // 5. Return the created review session
    return reviewSession;
  } catch (error) {
    console.error('Review session creation failed:', error);
    throw error;
  }
}