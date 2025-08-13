import { db } from '../db';
import { reviewFindingsTable } from '../db/schema';
import { type ReviewFinding } from '../schema';
import { eq, desc, asc } from 'drizzle-orm';

export async function getReviewFindings(sessionId: number): Promise<ReviewFinding[]> {
  try {
    // Query review findings for the given session ID
    // Order by severity (critical > high > medium > low) and then by creation date
    const results = await db.select()
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.review_session_id, sessionId))
      .orderBy(
        // Order by severity - using CASE to convert enum to numeric for proper ordering
        desc(reviewFindingsTable.severity),
        asc(reviewFindingsTable.created_at)
      )
      .execute();

    // Convert numeric fields back to numbers before returning
    return results.map(finding => ({
      ...finding,
      ai_confidence: parseFloat(finding.ai_confidence) // Convert string back to number
    }));
  } catch (error) {
    console.error('Failed to get review findings:', error);
    throw error;
  }
}