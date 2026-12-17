import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '@components/common/Button.jsx';
import { BackButton } from '@components/common/BackButton.jsx';
import { fetchTestDetailsAPI } from '../services/testAPI.js';

export const TestDetails = () => {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [test, setTest] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetchTestDetailsAPI(testId)
      .then((res) => {
        if (mounted) setTest(res?.data || res);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, [testId]);

  return (
    <div className="max-w-md mx-auto py-10 flex flex-col gap-6 animate-scale-in">
      <BackButton fallbackPath="/tests" className="self-start" />
      <div className="bg-white dark:bg-slate-900 border border-slate-205 dark:border-slate-800 rounded-xl p-8 shadow-sm flex flex-col gap-5 text-center">
        <div>
          <span className="text-[10px] font-bold text-indigo-505 uppercase">Assessment instructions</span>
          <h3 className="text-base font-bold text-slate-850 dark:text-white mt-1">
            {loading ? 'Loading assessment...' : (test?.title || 'Technical Assessment')}
          </h3>
          {test?.description && (
            <p className="text-xs text-slate-500 mt-1">{test.description}</p>
          )}
        </div>
        {test && (
          <div className="flex justify-center gap-4 text-[11px] font-mono text-slate-500">
            <span>{test.duration || 45} mins</span>
            <span>·</span>
            <span>{test.totalQuestions || 0} questions</span>
            <span>·</span>
            <span>Pass: {test.passingMarks || 60}</span>
          </div>
        )}
        <p className="text-xs text-slate-450 leading-relaxed">
          Ensure you have a stable network interface before starting the test. Once started, the timer cannot be paused.
        </p>
        <Button variant="primary" className="w-full mt-2" onClick={() => navigate(`/tests/${testId}/attempt`)}>
          Start Assessment
        </Button>
      </div>
    </div>
  );
};

export default TestDetails;
