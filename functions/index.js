const functions = require('firebase-functions');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();

// Environment-based redirect URL
const REDIRECT_URL = process.env.NODE_ENV === 'production' 
  ? 'https://arete.community' 
  : 'http://localhost:3000';

// Main redirect function
exports.redirect = functions.https.onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  
  // Extract short code from path
  const shortCode = req.path.substring(1); // Remove leading slash
  
  // Handle root path - redirect to main site
  if (!shortCode || shortCode === '') {
    return res.redirect(301, REDIRECT_URL);
  }
  
  try {
    // Look up the original URL
    const doc = await db.collection('short_urls').doc(shortCode).get();
    
    if (!doc.exists) {
      // Invalid code - redirect to main site
      return res.redirect(301, REDIRECT_URL);
    }
    
    const data = doc.data();
    const originalUrl = data.originalUrl;
    
    // Update analytics (don't wait for this to complete)
    doc.ref.update({
      clickCount: admin.firestore.FieldValue.increment(1),
      lastClicked: admin.firestore.FieldValue.serverTimestamp()
    }).catch(err => console.error('Analytics update failed:', err));
    
    // Redirect to original URL
    res.redirect(301, originalUrl);
    
  } catch (error) {
    console.error('Redirect error:', error);
    // On any error, redirect to main site
    res.redirect(301, REDIRECT_URL);
  }
});

// API endpoint to create short URLs (called from your main app)
exports.createShortUrl = functions.https.onCall(async (data, context) => {
  const { originalUrl, userId } = data;
  
  if (!originalUrl) {
    throw new functions.https.HttpsError('invalid-argument', 'Original URL is required');
  }
  
  // Generate short code
  const shortCode = generateShortCode();
  
  try {
    // Check if URL already exists
    const existingQuery = await db.collection('short_urls')
      .where('originalUrl', '==', originalUrl)
      .limit(1)
      .get();
    
    if (!existingQuery.empty) {
      const existingDoc = existingQuery.docs[0];
      return {
        shortCode: existingDoc.id,
        shortUrl: `https://aret.me/${existingDoc.id}`,
        originalUrl: originalUrl
      };
    }
    
    // Create new short URL
    await db.collection('short_urls').doc(shortCode).set({
      originalUrl: originalUrl,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      createdBy: userId || null,
      clickCount: 0,
      lastClicked: null
    });
    
    return {
      shortCode: shortCode,
      shortUrl: `https://aret.me/${shortCode}`,
      originalUrl: originalUrl
    };
    
  } catch (error) {
    console.error('Error creating short URL:', error);
    throw new functions.https.HttpsError('internal', 'Failed to create short URL');
  }
});

// Helper function to generate short codes
function generateShortCode(length = 7) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  
  return result;
}