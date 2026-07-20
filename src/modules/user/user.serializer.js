export const serializeUser = (user) => {
  if (!user) return null;

  return {
    id: user._id,
    fullName: user.fullName,
    name: user.fullName,
    email: user.email,
    countryIso: user.countryIso,
    countryCode: user.countryCode,
    phone: user.phone,
    accountType: user.accountType,
    dealerProfile: user.dealerProfile,
    isActive: user.isActive,
    isEmailVerified: user.isEmailVerified,
    isPhoneVerified: user.isPhoneVerified,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
};
