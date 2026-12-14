import { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@supabase/supabase-js';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { supabase, supabaseConfigured } from './src/lib/supabase';

type Role = 'customer' | 'therapist';
type ServiceRow = {
  id: string;
  name: string;
  duration_minutes: number;
  price: number;
  currency: string;
};
type BookingRow = {
  id: string;
  service_name: string;
  starts_at: string;
  status: string;
};

const services = [
  { name: 'Thai Massage', duration: '60 min', price: '$68', color: '#D8EDE6' },
  { name: 'Swedish Massage', duration: '75 min', price: '$82', color: '#E9E3F7' },
  { name: 'Deep Tissue', duration: '60 min', price: '$74', color: '#F7E6D8' },
  { name: 'Hot Stone', duration: '90 min', price: '$112', color: '#E0EAF7' },
];

const customerBookings = [
  { therapist: 'Maya Chen', service: 'Swedish Massage', date: 'Tue, 2 Dec', time: '10:30 AM', status: 'Confirmed' },
  { therapist: 'Alex Rivera', service: 'Thai Massage', date: 'Fri, 5 Dec', time: '2:00 PM', status: 'Pending' },
];

const therapistBookings = [
  { customer: 'Jordan Lee', service: 'Deep Tissue', date: 'Today', time: '11:00 AM', status: 'Confirmed' },
  { customer: 'Sam Wilson', service: 'Hot Stone', date: 'Today', time: '3:30 PM', status: 'Pending' },
];

function IconBadge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.iconBadge, { backgroundColor: color }]}>
      <Text style={styles.iconBadgeText}>{label}</Text>
    </View>
  );
}

export default function App() {
  const [role, setRole] = useState<Role>('customer');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(true);
  const [profileName, setProfileName] = useState('');
  const [serviceRows, setServiceRows] = useState<ServiceRow[]>([]);
  const [bookingRows, setBookingRows] = useState<BookingRow[]>([]);
  const [dashboardError, setDashboardError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const showDashboard = Boolean(session || isGuest);
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const isAuthWide = width >= 720;
  const cardWidth = useMemo(() => {
    if (width >= 1200) return '23%';
    if (width >= 700) return '48%';
    return '100%';
  }, [width]);

  useEffect(() => {
    if (!supabase) {
      setIsAuthBusy(false);
      return;
    }

    let active = true;
    const client = supabase;
    client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthMessage(error.message);
      setSession(data.session);
      setIsAuthBusy(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setAuthMessage(error instanceof Error ? error.message : 'Unable to restore your session.');
      setIsAuthBusy(false);
    });

    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession) setIsGuest(false);
      setIsAuthBusy(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session || !supabase) {
      setProfileName('');
      return;
    }

    let active = true;
    const client = supabase;
    const loadProfile = async () => {
      try {
        const { data, error } = await client
          .from('profiles')
          .select('full_name, role')
          .eq('id', session.user.id)
          .maybeSingle();
        if (!active) return;
        if (error) {
          setAuthMessage(`Signed in, but the profile could not be loaded: ${error.message}`);
          return;
        }
        if (data) {
          setProfileName(data.full_name || '');
          if (data.role === 'customer' || data.role === 'therapist') setRole(data.role);
        }
      } catch (error) {
        if (active) {
          setAuthMessage(
            error instanceof Error ? error.message : 'Signed in, but the profile could not be loaded.',
          );
        }
      }
    };
    void loadProfile();

    return () => {
      active = false;
    };
  }, [session]);

  useEffect(() => {
    if (!session || !supabase) {
      setServiceRows([]);
      setBookingRows([]);
      setDashboardError('');
      return;
    }

    let active = true;
    const client = supabase;
    const loadData = async () => {
      setDashboardError('');
      try {
        const [servicesResult, bookingsResult] = await Promise.all([
          client
            .from('services')
            .select('id, name, duration_minutes, price, currency')
            .eq('is_active', true)
            .order('name'),
          role === 'customer'
            ? client
                .from('bookings')
                .select('id, service_name, starts_at, status')
                .eq('customer_id', session.user.id)
                .order('starts_at', { ascending: true })
                .limit(10)
            : client
                .from('bookings')
                .select('id, service_name, starts_at, status')
                .eq('therapist_id', session.user.id)
                .order('starts_at', { ascending: true })
                .limit(10),
        ]);
        if (servicesResult.error) throw servicesResult.error;
        if (bookingsResult.error) throw bookingsResult.error;
        if (!active) return;
        setServiceRows((servicesResult.data ?? []) as ServiceRow[]);
        setBookingRows((bookingsResult.data ?? []) as BookingRow[]);
      } catch (error) {
        if (!active) return;
        setDashboardError(error instanceof Error ? error.message : 'Unable to load your Supabase data.');
      }
    };
    void loadData();

    return () => {
      active = false;
    };
  }, [session, role]);

  const submitAuth = async () => {
    if (!supabase) {
      setAuthMessage('Supabase is not configured. Check mobile/.env.local and restart Expo.');
      return;
    }
    if (authMode === 'register' && !fullName.trim()) {
      setAuthMessage('Enter your full name to create an account.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setAuthMessage('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setAuthMessage('Your password must be at least 8 characters.');
      return;
    }
    if (authMode === 'register' && password !== confirmPassword) {
      setAuthMessage('The passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setAuthMessage('');
    try {
      if (authMode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              role,
            },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setAuthMessage('Account created. Check your email to confirm your address, then sign in.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Authentication failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendPasswordReset = async () => {
    if (!supabase) {
      setAuthMessage('Supabase is not configured. Check mobile/.env.local and restart Expo.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setAuthMessage('Enter your email address above to receive a password reset link.');
      return;
    }
    setIsSubmitting(true);
    setAuthMessage('');
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (error) throw error;
      setAuthMessage('If an account exists for this email, a password reset link has been sent.');
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Could not send the password reset email.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const signOut = async () => {
    if (isGuest) {
      setIsGuest(false);
      return;
    }
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) setAuthMessage(`Could not sign out: ${error.message}`);
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Could not sign out.');
    }
  };
  const visibleServices = session
    ? serviceRows.map((service, index) => ({
        id: service.id,
        name: service.name,
        duration: `${service.duration_minutes} min`,
        price: `${service.price} ${service.currency}`,
        color: services[index % services.length].color,
      }))
    : services;
  const visibleBookings = session
    ? bookingRows.map((booking) => {
        const startsAt = new Date(booking.starts_at);
        return {
          id: booking.id,
          person: role === 'customer' ? 'Your therapist' : 'Customer booking',
          service: booking.service_name,
          date: startsAt.toLocaleDateString(),
          time: startsAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          status: booking.status.replaceAll('_', ' '),
        };
      })
    : (role === 'customer' ? customerBookings : therapistBookings).map((booking, index) => ({
        id: `${booking.time}-${index}`,
        person: 'therapist' in booking ? booking.therapist : booking.customer,
        service: booking.service,
        date: booking.date,
        time: booking.time,
        status: booking.status,
      }));

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      {!showDashboard ? (
        <ScrollView
          contentContainerStyle={[styles.authPage, isAuthWide && styles.authPageWide]}
          keyboardShouldPersistTaps="handled"
        >
        <View style={[styles.authCard, isAuthWide && styles.authCardWide]}>
          <View style={styles.authBrandMark}><Text style={styles.authBrandMarkText}>S</Text></View>
          <Text style={styles.authBrand}>SORA</Text>
          <Text style={styles.authTagline}>Massage Studio</Text>
          <Text style={styles.authTitle}>{authMode === 'login' ? 'Welcome back' : 'Create your account'}</Text>
          <Text style={styles.authSubtitle}>
            {authMode === 'login'
              ? 'Sign in to manage your appointments and bookings.'
              : 'Join Sora to book a massage or manage your therapist schedule.'}
          </Text>

          <View style={styles.authRoleSwitch} accessibilityRole="tablist">
            {(['customer', 'therapist'] as Role[]).map((item) => (
              <Pressable
                key={item}
                accessibilityRole="tab"
                accessibilityState={{ selected: role === item }}
                onPress={() => {
                  setRole(item);
                  setAuthMessage('');
                }}
                style={[styles.authRoleButton, role === item && styles.authRoleButtonActive]}
              >
                <Text style={[styles.authRoleText, role === item && styles.authRoleTextActive]}>
                  {item === 'customer' ? 'Customer' : 'Therapist'}
                </Text>
              </Pressable>
            ))}
          </View>

          {authMode === 'register' && (
            <View style={styles.authField}>
              <Text style={styles.authLabel}>Full name</Text>
              <TextInput
                accessibilityLabel="Full name"
                autoComplete="name"
                onChangeText={(value) => { setFullName(value); setAuthMessage(''); }}
                placeholder="Your name"
                placeholderTextColor="#9AA49E"
                style={styles.authInput}
                value={fullName}
              />
            </View>
          )}
          <View style={styles.authField}>
            <Text style={styles.authLabel}>Email address</Text>
            <TextInput
              accessibilityLabel="Email address"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              onChangeText={(value) => { setEmail(value); setAuthMessage(''); }}
              placeholder="you@example.com"
              placeholderTextColor="#9AA49E"
              style={styles.authInput}
              value={email}
            />
          </View>
          <View style={styles.authField}>
            <Text style={styles.authLabel}>Password</Text>
            <TextInput
              accessibilityLabel="Password"
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
              onChangeText={(value) => { setPassword(value); setAuthMessage(''); }}
              placeholder="At least 8 characters"
              placeholderTextColor="#9AA49E"
              secureTextEntry
              style={styles.authInput}
              value={password}
            />
          </View>
          {authMode === 'register' && (
            <View style={styles.authField}>
              <Text style={styles.authLabel}>Confirm password</Text>
              <TextInput
                accessibilityLabel="Confirm password"
                autoComplete="new-password"
                onChangeText={(value) => { setConfirmPassword(value); setAuthMessage(''); }}
                placeholder="Re-enter your password"
                placeholderTextColor="#9AA49E"
                secureTextEntry
                style={styles.authInput}
                value={confirmPassword}
              />
            </View>
          )}
          {!!authMessage && (
            <Text accessibilityLiveRegion="polite" style={styles.authMessage}>{authMessage}</Text>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={submitAuth}
            disabled={isSubmitting || isAuthBusy}
            style={styles.authSubmit}
          >
            <Text style={styles.authSubmitText}>
              {isAuthBusy ? 'Loading…' : isSubmitting ? 'Please wait…' : authMode === 'login' ? 'Sign in' : 'Create account'}
            </Text>
          </Pressable>
          {authMode === 'login' && (
            <Pressable accessibilityRole="button" disabled={isSubmitting} onPress={sendPasswordReset} style={styles.forgotButton}>
              <Text style={styles.authModeLink}>Forgot password?</Text>
            </Pressable>
          )}
          <View style={styles.authModeRow}>
            <Text style={styles.authModePrompt}>
              {authMode === 'login' ? "Don't have an account?" : 'Already have an account?'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setAuthMode(authMode === 'login' ? 'register' : 'login');
                setAuthMessage('');
              }}
            >
              <Text style={styles.authModeLink}>{authMode === 'login' ? 'Sign up' : 'Sign in'}</Text>
            </Pressable>
          </View>
          <Text style={styles.authNotice}>
            {supabaseConfigured
              ? 'Supabase authentication is configured. Apply the database migration in the Supabase SQL Editor before creating your first account.'
              : 'Supabase is not configured. Add your project URL and publishable key to mobile/.env.local.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsGuest(true)}
            style={styles.guestButton}
          >
            <Text style={styles.guestButtonText}>Continue as guest</Text>
          </Pressable>
        </View>
        </ScrollView>
      ) : (

      <View style={[styles.shell, isWide && styles.shellWide]}>
        {isWide && (
          <View style={styles.sidebar}>
            <Text style={styles.brand}>SORA</Text>
            <Text style={styles.brandSub}>Massage Studio</Text>
            <View style={styles.sidebarNav}>
              <Text style={[styles.navItem, styles.navItemActive]}>{role === 'customer' ? 'Discover' : 'Schedule'}</Text>
              <Text style={styles.navItem}>Bookings</Text>
              <Text style={styles.navItem}>Messages</Text>
              <Text style={styles.navItem}>Profile</Text>
            </View>
          </View>
        )}

        <View style={styles.main}>
          <View style={styles.topbar}>
            <View>
              <Text style={styles.greeting}>Good morning, {profileName || (role === 'customer' ? 'Jordan' : 'Maya')}</Text>
              <Text style={styles.title}>{role === 'customer' ? 'Find your calm' : 'Your schedule'}</Text>
            </View>
            {isGuest ? <View style={styles.roleSwitch} accessibilityRole="tablist">
              {(['customer', 'therapist'] as Role[]).map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: role === item }}
                  onPress={() => setRole(item)}
                  style={[styles.roleButton, role === item && styles.roleButtonActive]}
                >
                  <Text style={[styles.roleText, role === item && styles.roleTextActive]}>
                    {item === 'customer' ? 'Customer' : 'Therapist'}
                  </Text>
                </Pressable>
              ))}
            </View> : <Text style={styles.accountRole}>{role === 'customer' ? 'Customer account' : 'Therapist account'}</Text>}
            <Pressable accessibilityRole="button" onPress={signOut}>
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {!!dashboardError && (
              <Text accessibilityLiveRegion="polite" style={styles.authMessage}>{dashboardError}</Text>
            )}
            {role === 'customer' ? (
              <>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Popular services</Text>
                  <Pressable><Text style={styles.linkText}>View all</Text></Pressable>
                </View>
                <View style={styles.cardGrid}>
                  {visibleServices.map((service) => (
                    <Pressable key={service.name} style={[styles.serviceCard, { width: cardWidth }]}>
                      <IconBadge label="S" color={service.color} />
                      <Text style={styles.cardTitle}>{service.name}</Text>
                      <Text style={styles.cardMeta}>{service.duration} · {service.price}</Text>
                      <Text style={styles.bookText}>Book now</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Upcoming appointments</Text>
                  <Text style={styles.linkText}>{visibleBookings.length} bookings</Text>
                </View>
              </>
            ) : (
              <>
                <View style={styles.statsRow}>
                  <View style={styles.statCard}><Text style={styles.statValue}>6</Text><Text style={styles.cardMeta}>Today</Text></View>
                  <View style={styles.statCard}><Text style={styles.statValue}>12</Text><Text style={styles.cardMeta}>This week</Text></View>
                  <View style={styles.statCard}><Text style={styles.statValue}>$640</Text><Text style={styles.cardMeta}>Weekly earnings</Text></View>
                </View>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Today&apos;s bookings</Text>
                  <Text style={styles.linkText}>View calendar</Text>
                </View>
              </>
            )}

            <View style={styles.bookingList}>
              {visibleBookings.map((booking) => (
                <View key={booking.id} style={styles.bookingCard}>
                  <IconBadge label={booking.person.split(' ').map((part) => part[0]).join('')} color="#DCE9E4" />
                  <View style={styles.bookingDetails}>
                    <Text style={styles.cardTitle}>{booking.person}</Text>
                    <Text style={styles.cardMeta}>{booking.service}</Text>
                  </View>
                  <View style={styles.bookingTime}>
                    <Text style={styles.cardTitle}>{booking.date}</Text>
                    <Text style={styles.cardMeta}>{booking.time}</Text>
                  </View>
                  <View style={[styles.statusPill, booking.status.toLowerCase().includes('pending') && styles.statusPending]}>
                    <Text style={styles.statusText}>{booking.status}</Text>
                  </View>
                </View>
              ))}
            </View>

            {role === 'therapist' && (
              <View style={styles.actionRow}>
                <Pressable style={styles.primaryAction}><Text style={styles.primaryActionText}>Accept request</Text></Pressable>
                <Pressable style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Propose new time</Text></Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F7F8F5' },
  authPage: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  authPageWide: { paddingVertical: 36 },
  authCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E8ECE8',
    padding: 26,
    alignItems: 'stretch',
  },
  authCardWide: { padding: 36 },
  authBrandMark: { alignSelf: 'center', width: 48, height: 48, borderRadius: 16, backgroundColor: '#17372F', alignItems: 'center', justifyContent: 'center' },
  authBrandMarkText: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  authBrand: { color: '#17372F', fontSize: 18, fontWeight: '800', letterSpacing: 4, textAlign: 'center', marginTop: 12 },
  authTagline: { color: '#859089', fontSize: 12, textAlign: 'center', marginTop: 2 },
  authTitle: { color: '#17372F', fontSize: 25, fontWeight: '800', textAlign: 'center', marginTop: 28 },
  authSubtitle: { color: '#748078', fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8, marginBottom: 22 },
  authRoleSwitch: { flexDirection: 'row', backgroundColor: '#EEF2EF', borderRadius: 12, padding: 4, marginBottom: 20 },
  authRoleButton: { flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 9 },
  authRoleButtonActive: { backgroundColor: '#17372F' },
  authRoleText: { color: '#718078', fontSize: 13, fontWeight: '700' },
  authRoleTextActive: { color: '#FFFFFF' },
  authField: { marginBottom: 15 },
  authLabel: { color: '#34473F', fontSize: 12, fontWeight: '700', marginBottom: 7 },
  authInput: { height: 48, borderWidth: 1, borderColor: '#DCE3DE', borderRadius: 11, paddingHorizontal: 13, color: '#253B34', backgroundColor: '#FFFFFF', fontSize: 14 },
  authMessage: { color: '#9B4A3D', fontSize: 12, lineHeight: 18, marginBottom: 12 },
  authSubmit: { minHeight: 48, backgroundColor: '#17372F', borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  authSubmitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  authModeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 18 },
  authModePrompt: { color: '#748078', fontSize: 12 },
  authModeLink: { color: '#4E7568', fontSize: 12, fontWeight: '800' },
  forgotButton: { alignSelf: 'flex-end', paddingVertical: 10, paddingHorizontal: 2 },
  accountRole: { color: '#4E7568', fontSize: 12, fontWeight: '800' },
  authNotice: { color: '#89938D', fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 18 },
  guestButton: { alignSelf: 'center', padding: 10, marginTop: 8 },
  guestButtonText: { color: '#4E7568', fontSize: 12, fontWeight: '800' },
  signOutText: { color: '#4E7568', fontSize: 12, fontWeight: '800' },
  shell: { flex: 1 },
  shellWide: { flexDirection: 'row' },
  sidebar: {
    width: 224,
    backgroundColor: '#17372F',
    paddingTop: 44,
    paddingHorizontal: 28,
  },
  brand: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', letterSpacing: 4 },
  brandSub: { color: '#BBCAC5', marginTop: 4, fontSize: 12 },
  sidebarNav: { marginTop: 52, gap: 10 },
  navItem: { color: '#BBCAC5', paddingVertical: 12, paddingHorizontal: 12, borderRadius: 10, fontWeight: '600' },
  navItemActive: { color: '#17372F', backgroundColor: '#E8F0EC' },
  main: { flex: 1, minWidth: 0 },
  topbar: {
    minHeight: 112,
    paddingHorizontal: 24,
    paddingVertical: 20,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E7EBE7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  greeting: { color: '#7B8782', fontSize: 12, marginBottom: 4 },
  title: { color: '#17372F', fontSize: 24, fontWeight: '800' },
  roleSwitch: { flexDirection: 'row', backgroundColor: '#EEF2EF', borderRadius: 12, padding: 4 },
  roleButton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9 },
  roleButtonActive: { backgroundColor: '#17372F' },
  roleText: { color: '#718078', fontSize: 12, fontWeight: '700' },
  roleTextActive: { color: '#FFFFFF' },
  content: { padding: 24, gap: 18, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: '#17372F', fontSize: 18, fontWeight: '800' },
  linkText: { color: '#4E7568', fontSize: 13, fontWeight: '700' },
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  serviceCard: {
    minWidth: 180,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E8ECE8',
    padding: 16,
  },
  iconBadge: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  iconBadgeText: { color: '#17372F', fontWeight: '800' },
  cardTitle: { color: '#253B34', fontSize: 14, fontWeight: '800' },
  cardMeta: { color: '#859089', fontSize: 12, marginTop: 5 },
  bookText: { color: '#4E7568', fontSize: 12, fontWeight: '800', marginTop: 14 },
  bookingList: { gap: 10 },
  bookingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E8ECE8',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  bookingDetails: { flex: 1, marginLeft: 12 },
  bookingTime: { alignItems: 'flex-end', marginRight: 12 },
  statusPill: { backgroundColor: '#DDECE5', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  statusPending: { backgroundColor: '#F5EAD2' },
  statusText: { color: '#4E7568', fontSize: 11, fontWeight: '800' },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  statCard: { flexGrow: 1, minWidth: 150, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#E8ECE8' },
  statValue: { color: '#17372F', fontSize: 24, fontWeight: '800' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  primaryAction: { backgroundColor: '#17372F', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 13 },
  primaryActionText: { color: '#FFFFFF', fontWeight: '800' },
  secondaryAction: { borderWidth: 1, borderColor: '#B7C5BF', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 13 },
  secondaryActionText: { color: '#17372F', fontWeight: '800' },
});
