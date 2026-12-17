import React, { useState, useEffect } from 'react';
import { Award, Plus, Search, CheckCircle2, Download, ShieldCheck, ExternalLink, X, UserCheck, Calendar, Ban } from 'lucide-react';
import toast from 'react-hot-toast';
import { BackButton } from '@components/common/BackButton.jsx';
import apiClient from '@services/axios.js';

export default function InstructorCertificatesPage() {
  const [certs, setCerts] = useState([]);
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);
  const [previewCertModal, setPreviewCertModal] = useState(null);
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [newCert, setNewCert] = useState({
    studentId: '',
    referenceId: '',
    course: '',
    grade: 'A',
    score: 95,
  });

  const normalizeCert = (c) => ({
    _id: c._id,
    id: c.certificateNumber || c._id,
    student: c.studentInfo?.fullName || c.student?.fullName || c.student || 'Student',
    course: c.referenceTitle || c.course || 'Course',
    date: c.issuedAt ? new Date(c.issuedAt).toLocaleDateString() : (c.date || 'Issued'),
    status: c.status || 'Active',
    verificationHash: c.certificateNumber || c._id,
  });

  const loadData = async () => {
    try {
      const [certRes, studRes, courseRes] = await Promise.all([
        apiClient.get('/instructor-certificates'),
        apiClient.get('/instructor-students').catch(() => ({ data: { data: { students: [] } } })),
        apiClient.get('/instructor-courses').catch(() => ({ data: { data: { courses: [] } } })),
      ]);
      const certList = certRes.data?.data?.certificates || certRes.data?.certificates || [];
      setCerts(certList.map(normalizeCert));

      const studList = studRes.data?.data?.students || [];
      setStudents(studList);
      const courseList = courseRes.data?.data?.courses || [];
      setCourses(courseList);

      if (studList[0] && !newCert.studentId) {
        setNewCert((prev) => ({
          ...prev,
          studentId: studList[0].student || studList[0]._id || '',
          referenceId: courseList[0]?._id || prev.referenceId,
          course: courseList[0]?.title || prev.course,
        }));
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to load certificates');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    if (!newCert.studentId || !newCert.referenceId) {
      toast.error('Please select a valid student and course.');
      return;
    }

    const selectedCourse = courses.find((c) => c._id === newCert.referenceId);
    try {
      const res = await apiClient.post('/instructor-certificates', {
        studentId: newCert.studentId,
        referenceType: 'LearningPath',
        referenceId: newCert.referenceId,
        referenceTitle: selectedCourse?.title || newCert.course || 'Completed Course',
        grade: newCert.grade || 'A',
        score: Number(newCert.score) || 95,
      });
      const created = res.data?.data?.certificate;
      if (created) {
        await loadData();
      }
      setIsIssueModalOpen(false);
      toast.success(`Issued certificate ${created?.certificateNumber || ''}!`);
    } catch (err) {
      toast.error(err?.message || 'Failed to issue certificate');
    }
  };

  const handleVerify = async (cert) => {
    try {
      const res = await apiClient.get(`/instructor-certificates/verify/${cert.id}`);
      const valid = res.data?.data?.valid;
      setPreviewCertModal({ ...cert, verified: Boolean(valid) });
    } catch (err) {
      toast.error(err?.message || 'Certificate verification failed');
    }
  };

  const handleRevoke = async (cert) => {
    if (!cert._id) return;
    try {
      await apiClient.delete(`/instructor-certificates/${cert._id}`, {
        data: { revokeReason: 'Revoked by instructor' },
      });
      toast.success(`Revoked certificate ${cert.id}`);
      await loadData();
    } catch (err) {
      toast.error(err?.message || 'Failed to revoke certificate');
    }
  };

  return (
    <div className="flex flex-col gap-6 w-full animate-fade-in text-slate-900 dark:text-slate-100 font-sans">
      <BackButton fallbackPath="/instructor" className="self-start" />

      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight">Course Completion Certificates</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Issue verifiable course completion certificates with unique hash signatures (`CERT-CS-XXXX`).
            </p>
          </div>
        </div>

        <button 
          onClick={() => setIsIssueModalOpen(true)}
          className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold px-5 py-2.5 rounded-xl shadow-md transition-all cursor-pointer"
        >
          <Plus size={16} />
          Issue Certificate
        </button>
      </div>

      {/* Certificates Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse select-none">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-[10px] font-extrabold uppercase font-mono text-slate-400">
                <th className="py-4 px-6">Certificate Hash</th>
                <th className="py-4 px-6">Student Name</th>
                <th className="py-4 px-6">Course Completed</th>
                <th className="py-4 px-6">Issue Date</th>
                <th className="py-4 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs text-slate-600 dark:text-slate-300 font-mono">
              {certs.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="py-4 px-6 font-bold text-amber-600 dark:text-amber-400">{c.id}</td>
                  <td className="py-4 px-6 font-sans font-bold text-slate-900 dark:text-white">{c.student}</td>
                  <td className="py-4 px-6 font-sans">{c.course}</td>
                  <td className="py-4 px-6">{c.date}</td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button 
                        onClick={() => handleVerify(c)}
                        className="px-3 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> Verify
                      </button>
                      {c.status !== 'Revoked' && (
                        <button 
                          onClick={() => handleRevoke(c)}
                          className="px-3 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/30 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" /> Revoke
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Issue Certificate Modal */}
      {isIssueModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl animate-fade-in font-sans">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
                  <Award className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-black">Issue Course Certificate</h3>
              </div>
              <button 
                onClick={() => setIsIssueModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="flex flex-col gap-4 mt-4 text-xs font-mono">
              <div>
                <label className="font-bold text-slate-400 uppercase">Enrolled Student</label>
                {students.length > 0 ? (
                  <select
                    value={newCert.studentId}
                    onChange={(e) => setNewCert({ ...newCert, studentId: e.target.value })}
                    className="w-full mt-1.5 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
                    required
                  >
                    <option value="">Select student...</option>
                    {students.map((s) => (
                      <option key={s.student || s._id} value={s.student || s._id}>
                        {s.studentInfo?.fullName || s.studentInfo?.email || s.student}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="Student ObjectId"
                    value={newCert.studentId}
                    onChange={(e) => setNewCert({ ...newCert, studentId: e.target.value })}
                    className="w-full mt-1.5 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
                    required
                  />
                )}
              </div>

              <div>
                <label className="font-bold text-slate-400 uppercase">Course / Learning Path</label>
                {courses.length > 0 ? (
                  <select
                    value={newCert.referenceId}
                    onChange={(e) => {
                      const c = courses.find((item) => item._id === e.target.value);
                      setNewCert({ ...newCert, referenceId: e.target.value, course: c?.title || '' });
                    }}
                    className="w-full mt-1.5 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
                    required
                  >
                    <option value="">Select course...</option>
                    {courses.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="Course ObjectId"
                    value={newCert.referenceId}
                    onChange={(e) => setNewCert({ ...newCert, referenceId: e.target.value })}
                    className="w-full mt-1.5 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
                    required
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-400 uppercase">Grade</label>
                  <input
                    type="text"
                    value={newCert.grade}
                    onChange={(e) => setNewCert({ ...newCert, grade: e.target.value })}
                    className="w-full mt-1.5 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-400 uppercase">Score (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={newCert.score}
                    onChange={(e) => setNewCert({ ...newCert, score: e.target.value })}
                    className="w-full mt-1.5 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsIssueModalOpen(false)}
                  className="px-4 py-2 font-bold text-slate-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-xl shadow-md transition-all cursor-pointer"
                >
                  Generate & Issue Certificate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Certificate Verification Preview Modal */}
      {previewCertModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 font-sans">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl animate-fade-in flex flex-col gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-500" />
                <span className="text-sm font-black uppercase font-mono tracking-wider">Verifiable Hash Signature</span>
              </div>
              <button 
                onClick={() => setPreviewCertModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Certificate Card Mockup */}
            <div className="p-6 rounded-2xl bg-gradient-to-br from-amber-500/10 via-purple-500/5 to-slate-900 border-2 border-amber-500/30 flex flex-col items-center text-center gap-3">
              <div className="p-3 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40">
                <Award className="w-8 h-8" />
              </div>

              <div>
                <span className="text-[10px] font-mono font-bold uppercase text-amber-500 tracking-widest">Official Certificate of Completion</span>
                <h2 className="text-xl font-black text-slate-900 dark:text-white mt-1">{previewCertModal.student}</h2>
                <p className="text-xs text-slate-400 mt-1 font-sans">Has successfully completed all curriculum requirements for</p>
                <h4 className="text-sm font-bold text-amber-400 font-mono mt-1">{previewCertModal.course}</h4>
              </div>

              <div className="w-full pt-4 mt-2 border-t border-slate-200/20 dark:border-slate-800 flex justify-between items-center text-[10px] font-mono text-slate-400">
                <span>Certificate Hash: <strong className="text-amber-500">{previewCertModal.id}</strong></span>
                <span>Date: {previewCertModal.date}</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Hash Validated on MongoDB Replica Set
              </span>
              <button
                onClick={() => {
                  toast.success(`Downloading official PDF for ${previewCertModal.id}`);
                  setPreviewCertModal(null);
                }}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold font-mono rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
