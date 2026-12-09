import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'حدث خطأ غير متوقع في التطبيق.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      let friendlyText = 'حدث خطأ أثناء معالجة البيانات. يرجى تحديث الصفحة والمحاولة من جديد.';
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed?.error && String(parsed.error).includes('permission-denied')) {
          friendlyText = 'عذراً، لا تملك الصلاحية الكافية لتنفيذ هذا الإجراء أو انتهت صلاحية الجلسة.';
        } else if (parsed?.error && String(parsed.error).includes('Quota exceeded')) {
          friendlyText = 'تم بلوغ الحد اليومي المؤقت لقاعدة البيانات. يرجى المحاولة لاحقاً.';
        }
      } catch {
        // Not JSON
      }

      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#FAF8F5] text-[#1A2421] flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-white border border-[#E5DFD3] rounded-2xl p-8 text-center space-y-5">
            <div className="w-12 h-12 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-[#1A2421]">تنبيه تقني</h2>
              <p className="text-sm text-[#52605B] leading-relaxed">{friendlyText}</p>
            </div>
            <button
              onClick={this.handleReset}
              className="w-full min-h-[44px] px-5 py-2.5 bg-[#065F46] hover:bg-[#047857] text-white text-sm font-medium rounded-xl transition-colors inline-flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة تحميل الصفحة</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
