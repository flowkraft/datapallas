/*
    DocumentBurster is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 2 of the License, or
    (at your option) any later version.

    DocumentBurster is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with DocumentBurster.  If not, see <http://www.gnu.org/licenses/>
 */
package com.sourcekraft.documentburster.job.model;

import com.sourcekraft.documentburster.utils.DumpToString;

import jakarta.xml.bind.annotation.XmlRootElement;

@XmlRootElement(name = "job")
public class JobDetails extends DumpToString {

    /**
	 * 
	 */
	private static final long serialVersionUID = -5480800637732955597L;
	
	public String filepath;
    public String jobtype;

	/**
	 * The process that runs the job, and when that process started (an ISO-8601 instant): together they say whether
	 * the job's process still runs (JobUtils.processHasEnded). The id alone does not: a process started later may get
	 * the same one, as a Docker server's JVM, restarted, usually does.
	 */
	public Long processid;
	public String processstart;

}
