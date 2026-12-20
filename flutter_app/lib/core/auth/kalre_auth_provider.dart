import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

enum KalreAuthStatus { unauthenticated, authenticated, preview }

@immutable
class KalreAuthUser {
  const KalreAuthUser({
    required this.uid,
    required this.email,
    this.displayName,
    this.emailVerified = false,
  });

  final String uid;
  final String email;
  final String? displayName;
  final bool emailVerified;
}

@immutable
class KalreAuthState {
  const KalreAuthState({
    this.status = KalreAuthStatus.unauthenticated,
    this.user,
    this.isBusy = false,
    this.errorCode,
    this.errorMessage,
    this.firebaseAvailable = false,
  });

  final KalreAuthStatus status;
  final KalreAuthUser? user;
  final bool isBusy;
  final String? errorCode;
  final String? errorMessage;
  final bool firebaseAvailable;

  bool get isAuthenticated => status == KalreAuthStatus.authenticated;
  bool get isPreview => status == KalreAuthStatus.preview;
  bool get canAccessApp => isAuthenticated || isPreview;

  KalreAuthState copyWith({
    KalreAuthStatus? status,
    Object? user = _unset,
    bool? isBusy,
    Object? errorCode = _unset,
    Object? errorMessage = _unset,
    bool? firebaseAvailable,
  }) {
    return KalreAuthState(
      status: status ?? this.status,
      user: identical(user, _unset) ? this.user : user as KalreAuthUser?,
      isBusy: isBusy ?? this.isBusy,
      errorCode: identical(errorCode, _unset)
          ? this.errorCode
          : errorCode as String?,
      errorMessage: identical(errorMessage, _unset)
          ? this.errorMessage
          : errorMessage as String?,
      firebaseAvailable: firebaseAvailable ?? this.firebaseAvailable,
    );
  }
}

const Object _unset = Object();

class KalreAuthException implements Exception {
  const KalreAuthException(this.code, [this.message]);

  final String code;
  final String? message;

  @override
  String toString() => 'KalreAuthException($code, $message)';
}

abstract class KalreAuthRepository {
  bool get isAvailable;
  KalreAuthUser? get currentUser;
  Stream<KalreAuthUser?> authStateChanges();
  Future<KalreAuthUser> signInWithEmail(String email, String password);
  Future<KalreAuthUser> signUpWithEmail(String email, String password);
  Future<void> sendPasswordReset(String email);
  Future<void> sendEmailVerification();
  Future<KalreAuthUser?> reloadUser();
  Future<String?> getIdToken({bool forceRefresh = false});
  Future<void> signOut();
}

class FirebaseKalreAuthRepository implements KalreAuthRepository {
  FirebaseKalreAuthRepository();

  @override
  bool get isAvailable => Firebase.apps.isNotEmpty;

  FirebaseAuth _requireAuth() {
    if (!isAvailable) {
      throw const KalreAuthException(
        'firebase-unconfigured',
        'Firebase Auth is not configured on this device yet.',
      );
    }
    return FirebaseAuth.instance;
  }

  KalreAuthUser? _mapUser(User? user) {
    if (user == null) return null;
    return KalreAuthUser(
      uid: user.uid,
      email: user.email ?? '',
      displayName: user.displayName,
      emailVerified: user.emailVerified,
    );
  }

  @override
  KalreAuthUser? get currentUser =>
      isAvailable ? _mapUser(FirebaseAuth.instance.currentUser) : null;

  @override
  Stream<KalreAuthUser?> authStateChanges() {
    if (!isAvailable) return const Stream<KalreAuthUser?>.empty();
    return FirebaseAuth.instance.authStateChanges().map(_mapUser);
  }

  @override
  Future<KalreAuthUser> signInWithEmail(String email, String password) async {
    final auth = _requireAuth();
    try {
      final cred = await auth.signInWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );
      final mapped = _mapUser(cred.user);
      if (mapped == null) {
        throw const KalreAuthException('user-not-found');
      }
      return mapped;
    } on FirebaseAuthException catch (e) {
      throw KalreAuthException(e.code, e.message);
    }
  }

  @override
  Future<KalreAuthUser> signUpWithEmail(String email, String password) async {
    final auth = _requireAuth();
    try {
      final cred = await auth.createUserWithEmailAndPassword(
        email: email.trim(),
        password: password,
      );
      final user = cred.user;
      if (user == null) {
        throw const KalreAuthException('internal-error');
      }
      unawaited(user.sendEmailVerification().catchError((_) {}));
      return _mapUser(user)!;
    } on FirebaseAuthException catch (e) {
      throw KalreAuthException(e.code, e.message);
    }
  }

  @override
  Future<void> sendPasswordReset(String email) async {
    final auth = _requireAuth();
    try {
      await auth.sendPasswordResetEmail(email: email.trim());
    } on FirebaseAuthException catch (e) {
      throw KalreAuthException(e.code, e.message);
    }
  }

  @override
  Future<void> sendEmailVerification() async {
    final auth = _requireAuth();
    final user = auth.currentUser;
    if (user == null) return;
    try {
      await user.sendEmailVerification();
    } on FirebaseAuthException catch (e) {
      throw KalreAuthException(e.code, e.message);
    }
  }

  @override
  Future<KalreAuthUser?> reloadUser() async {
    if (!isAvailable) return null;
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) return null;
    await user.reload();
    return _mapUser(FirebaseAuth.instance.currentUser);
  }

  @override
  Future<String?> getIdToken({bool forceRefresh = false}) async {
    if (!isAvailable) return null;
    return FirebaseAuth.instance.currentUser?.getIdToken(forceRefresh);
  }

  @override
  Future<void> signOut() async {
    if (!isAvailable) return;
    await FirebaseAuth.instance.signOut();
  }
}

final kalreAuthRepositoryProvider = Provider<KalreAuthRepository>((ref) {
  return FirebaseKalreAuthRepository();
});

class KalreAuthNotifier extends Notifier<KalreAuthState> {
  StreamSubscription<KalreAuthUser?>? _sub;

  KalreAuthRepository get _repo => ref.read(kalreAuthRepositoryProvider);

  @override
  KalreAuthState build() {
    final repo = ref.watch(kalreAuthRepositoryProvider);
    _sub?.cancel();
    _sub = repo.authStateChanges().listen((user) {
      if (user != null) {
        state = state.copyWith(
          status: KalreAuthStatus.authenticated,
          user: user,
          isBusy: false,
          errorCode: null,
          errorMessage: null,
          firebaseAvailable: repo.isAvailable,
        );
      } else if (state.status == KalreAuthStatus.authenticated) {
        state = state.copyWith(
          status: KalreAuthStatus.unauthenticated,
          user: null,
          isBusy: false,
          firebaseAvailable: repo.isAvailable,
        );
      }
    });
    ref.onDispose(() => _sub?.cancel());

    final current = repo.currentUser;
    return KalreAuthState(
      status: current != null
          ? KalreAuthStatus.authenticated
          : KalreAuthStatus.unauthenticated,
      user: current,
      firebaseAvailable: repo.isAvailable,
    );
  }

  void clearError() {
    if (state.errorCode != null || state.errorMessage != null) {
      state = state.copyWith(errorCode: null, errorMessage: null);
    }
  }

  void enterPreviewMode() {
    state = state.copyWith(
      status: KalreAuthStatus.preview,
      user: null,
      isBusy: false,
      errorCode: null,
      errorMessage: null,
    );
  }

  Future<bool> signInWithEmail(String email, String password) async {
    state = state.copyWith(isBusy: true, errorCode: null, errorMessage: null);
    try {
      final user = await _repo.signInWithEmail(email, password);
      state = state.copyWith(
        status: KalreAuthStatus.authenticated,
        user: user,
        isBusy: false,
        errorCode: null,
        errorMessage: null,
      );
      return true;
    } on KalreAuthException catch (e) {
      state = state.copyWith(
        isBusy: false,
        errorCode: e.code,
        errorMessage: e.message,
      );
      return false;
    } catch (e) {
      state = state.copyWith(
        isBusy: false,
        errorCode: 'unknown',
        errorMessage: e.toString(),
      );
      return false;
    }
  }

  Future<bool> signUpWithEmail(String email, String password) async {
    state = state.copyWith(isBusy: true, errorCode: null, errorMessage: null);
    try {
      final user = await _repo.signUpWithEmail(email, password);
      state = state.copyWith(
        status: KalreAuthStatus.authenticated,
        user: user,
        isBusy: false,
        errorCode: null,
        errorMessage: null,
      );
      return true;
    } on KalreAuthException catch (e) {
      state = state.copyWith(
        isBusy: false,
        errorCode: e.code,
        errorMessage: e.message,
      );
      return false;
    } catch (e) {
      state = state.copyWith(
        isBusy: false,
        errorCode: 'unknown',
        errorMessage: e.toString(),
      );
      return false;
    }
  }

  Future<bool> sendPasswordReset(String email) async {
    state = state.copyWith(isBusy: true, errorCode: null, errorMessage: null);
    try {
      await _repo.sendPasswordReset(email);
      state = state.copyWith(isBusy: false, errorCode: null, errorMessage: null);
      return true;
    } on KalreAuthException catch (e) {
      state = state.copyWith(
        isBusy: false,
        errorCode: e.code,
        errorMessage: e.message,
      );
      return false;
    } catch (e) {
      state = state.copyWith(
        isBusy: false,
        errorCode: 'unknown',
        errorMessage: e.toString(),
      );
      return false;
    }
  }

  Future<bool> sendEmailVerification() async {
    try {
      await _repo.sendEmailVerification();
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> reloadVerificationStatus() async {
    try {
      final refreshed = await _repo.reloadUser();
      if (refreshed != null) {
        state = state.copyWith(
          status: KalreAuthStatus.authenticated,
          user: refreshed,
        );
      }
    } catch (_) {}
  }

  Future<String?> getIdToken({bool forceRefresh = false}) async {
    if (state.status != KalreAuthStatus.authenticated) return null;
    try {
      return await _repo.getIdToken(forceRefresh: forceRefresh);
    } catch (_) {
      return null;
    }
  }

  Future<void> signOut() async {
    state = state.copyWith(isBusy: true);
    try {
      if (state.status == KalreAuthStatus.authenticated) {
        await _repo.signOut();
      }
    } finally {
      state = KalreAuthState(
        status: KalreAuthStatus.unauthenticated,
        firebaseAvailable: _repo.isAvailable,
      );
    }
  }
}

final kalreAuthProvider = NotifierProvider<KalreAuthNotifier, KalreAuthState>(
  KalreAuthNotifier.new,
);

String kalreAuthErrorLabel(String? code, {required bool isId}) {
  return switch (code) {
    'invalid-credential' || 'user-not-found' || 'wrong-password' =>
      isId ? 'Email atau kata sandi salah.' : 'Invalid email or password.',
    'email-already-in-use' =>
      isId ? 'Email sudah terdaftar.' : 'This email is already registered.',
    'weak-password' => isId
        ? 'Kata sandi minimal 6 karakter.'
        : 'Password must be at least 6 characters.',
    'invalid-email' =>
      isId ? 'Format email tidak valid.' : 'Please enter a valid email address.',
    'too-many-requests' => isId
        ? 'Terlalu banyak percobaan. Coba lagi nanti.'
        : 'Too many attempts. Please try again later.',
    'network-request-failed' => isId
        ? 'Koneksi bermasalah. Periksa jaringan kamu.'
        : 'Network error. Check your connection.',
    'firebase-unconfigured' => isId
        ? 'Autentikasi Firebase belum dikonfigurasi di perangkat ini. Gunakan pratinjau aplikasi.'
        : 'Firebase Auth is not configured on this device yet. Use preview mode.',
    _ => isId ? 'Gagal masuk. Coba lagi.' : 'Authentication failed. Please try again.',
  };
}
