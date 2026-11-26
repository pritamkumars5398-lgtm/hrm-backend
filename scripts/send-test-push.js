const admin = require('firebase-admin');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

if (!projectId || !clientEmail || !privateKey) {
  console.error('Missing Firebase credentials in .env');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
});

const targetToken = process.argv[2];

if (!targetToken) {
  console.log(`
Usage:
  node scripts/send-test-push.js <FCM_DEVICE_TOKEN>

Example:
  node scripts/send-test-push.js dK9...:APA91bF...
`);
  process.exit(0);
}

async function sendTest() {
  try {
    const messaging = admin.messaging();
    const response = await messaging.send({
      token: targetToken,
      notification: {
        title: 'Keystone HRM Test Push',
        body: 'This is a test notification from Firebase Cloud Messaging.',
      },
      data: {
        link: '/dashboard',
      },
    });
    console.log('Successfully sent message:', response);
  } catch (error) {
    console.error('Error sending message:', error);
  }
}

sendTest();

