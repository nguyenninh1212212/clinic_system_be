export interface StoredNotification {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string;
  isRead: boolean;
  userId: string | null;
  patientAccountId: string | null;
  createdAt: Date;
}
