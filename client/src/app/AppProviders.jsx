import React from 'react';
import { Provider } from 'react-redux';
import AppRouter from '../routes/AppRouter.jsx';
import { store } from './store.jsx';
import { ThemeProvider } from '../providers/ThemeProvider.jsx';
import { ToastProvider } from '../providers/ToastProvider.jsx';

export const AppProviders = ({ children }) => {
  return (
    <Provider store={store}>
      <AppRouter>
        <ThemeProvider>
          <ToastProvider>
            {children}
          </ToastProvider>
        </ThemeProvider>
      </AppRouter>
    </Provider>
  );
};

export default AppProviders;
