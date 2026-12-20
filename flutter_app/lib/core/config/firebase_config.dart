import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Firebase configuration matching `kalreapp` (strictly independent project).
class KalreFirebaseConfig {
  KalreFirebaseConfig._();

  static const String projectId = 'kalreapp';
  static const String authDomain = 'kalreapp.firebaseapp.com';
  static const String webAppId = '1:1087983963020:web:4f77ef36c80d8cf27824a9';
  static const String apiBaseUrl = 'https://kalre.web.app';
}

/// Safely initializes Firebase when platform config (`google-services.json` /
/// `GoogleService-Info.plist`) is present. Returns `true` if Firebase is ready.
Future<bool> tryInitializeKalreFirebase() async {
  if (Firebase.apps.isNotEmpty) return true;
  try {
    await Firebase.initializeApp();
    return Firebase.apps.isNotEmpty;
  } on FirebaseException catch (e) {
    debugPrint('Kalre Firebase init skipped (${e.code}): ${e.message}');
    return false;
  } on MissingPluginException {
    return false;
  } on UnsupportedError {
    return false;
  } catch (e) {
    debugPrint('Kalre Firebase init skipped: $e');
    return false;
  }
}
