package com.synapse.moodys;

import android.app.KeyguardManager;
import android.content.Context;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// App lock with the system prompt (fingerprint / face, with the screen-lock PIN as fallback). No library needed.
@CapacitorPlugin(name = "Bio")
public class BioPlugin extends Plugin {
    @PluginMethod
    public void status(PluginCall call) {
        KeyguardManager k = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        JSObject o = new JSObject();
        o.put("available", Build.VERSION.SDK_INT >= 28 && k != null && k.isDeviceSecure());
        call.resolve(o);
    }

    // hides the app's content in the recent-apps preview (and blocks screenshots) while the lock is on
    @PluginMethod
    public void secure(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void auth(final PluginCall call) {
        if (Build.VERSION.SDK_INT < 28) { call.reject("unsupported"); return; }
        final String title = call.getString("title", "Moodys");
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    BiometricPrompt.Builder b = new BiometricPrompt.Builder(getContext()).setTitle(title);
                    if (Build.VERSION.SDK_INT >= 30) {
                        b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
                    } else if (Build.VERSION.SDK_INT == 29) {
                        b.setDeviceCredentialAllowed(true);
                    } else {
                        b.setNegativeButton("Cancel", getContext().getMainExecutor(), (d, w) -> call.reject("cancel"));
                    }
                    b.build().authenticate(new CancellationSignal(), getContext().getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) { call.resolve(); }

                        @Override
                        public void onAuthenticationError(int code, CharSequence message) { call.reject(String.valueOf(message)); }
                    });
                } catch (Exception e) {
                    call.reject("error", e);
                }
            }
        });
    }
}
